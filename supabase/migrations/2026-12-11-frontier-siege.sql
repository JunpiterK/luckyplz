-- =====================================================================
-- Migration: 스페이스-Z 은하 개척 — 주간 성채전(Keep Siege)의 공유 세계 (서버)
-- Date:      2026-12-11
-- Spec:      docs/spacez_frontier/SIEGE.md (§9 가 이 파일의 계약이다) · 규칙 원천 scripts/frontier/src/32-siege.js (SZFS)
-- Apply:     빛길 SQL(2026-12-10-frontier-social.sql) 다음에 적용한다. Supabase SQL Editor 에 통째로 붙여 넣고 Run.
--            멱등(다시 돌려도 같다) — begin/commit 으로 감싸 끝의 자가 시험이 실패하면 전체가 취소된다. 맨 끝 select 한 행이 확인 결과다.
--
-- 이 파일이 하는 일
--   * szf_keep · szf_siege_* 표 13개(전부 RLS 켜고 정책 없음, anon/authenticated 권한 없음)와 함수(SECURITY DEFINER, search_path 고정).
--     클라이언트는 표를 직접 읽지 않는다 — RPC 로만. (RPC 8개: view·guest 는 손님 허용, vote·fort·add·preset·claim·keep_share 는 로그인.)
--   * 빛길 SQL 의 객체는 만들거나 바꾸지 않는다. 그 파일의 시계(szf_now·szf_day·szf_kweek·szf_kseason·szf_week)·한도(szf_guard)·
--     정지/차단(szf_suspended·szf_banned_of)·연합(szf_bloc_of)을 그대로 쓴다. 그 파일이 없으면 맨 위에서 어디를 먼저 적용할지 알리고 멈춘다
--     (plpgsql 은 만들 때 표 참조를 검사하지 않아 '만들어졌다'는 아무것도 증명하지 못한다 — 그래서 선행 확인 + 끝의 자가 시험).
--
-- 기기의 SZFS(32-siege.js)와 한 자리도 다르지 않게 — 점수는 전부 정수(천분율)로 계산한다
--   * 무인 함대 기본값: 'siege|주|섹터|연합|편' 의 fnv1a32(ASCII) → 파크-밀러 한 걸음(x·48271 mod 2^31-1) → u = x % 1001. 편 글자(a/d)가 씨앗에 들어간다.
--   * 여덟 기둥 1000·707·577·500·447·408·378·354 + 꼬리 100 × min(꼬리 점수, 240). 곱셈 뒤 나눗셈은 내림, 수비대는 사사오입.
--   * 수비대: 중립 1.6G · 가진 성채 round(1.1G·max(0.4, 1−0.15(가진 수−1))) + 보강(≤ round(0.4G)). 따라잡기 min(0.36, 0.12·차).
--   * G = clamp(2W, 12, 30), W = 지난주 3점 이상 낸 계정 수(모르면 12). 시즌 첫 주(주 % 4 = 0)는 모두 중립에서 시작(지난 시즌 주인을 보지 않는다).
--
-- 결정 사항
--   * 판정은 판정 시각(일 22:00 관제 시각) 뒤 첫 호출이 한다(pg_cron 없음): pg_advisory_xact_lock 으로 줄 세우고, 아직 판정 안 한 주를
--     오래된 주부터 차례로 채운다(지난주의 주인이 이번 주 수비대를 정하므로 건너뛰지 않는다). 성채 4곳의 결과·주인·성채지기·판정 표지를 한 트랜잭션에 쓴다.
--   * 늦은 쓰기: szf_siege_add·szf_siege_guest 는 같은 잠금을 '공유 모드'로 잡은 뒤 그 주가 판정됐는지 다시 보고 szf:closed. 잠금을 기다리는 사이 판정이 끝난
--     경우까지 막는다(시각이 아니라 판정 표지가 기준).
--   * 목표는 토요일 00:00 에 얼린다(첫 호출이 얼려도 같다 — 선포 표·보강은 평시에만 바뀐다). 표는 낼 때의 연합으로 센다(그 뒤 연합을 옮겨도 안 움직인다).
--   * 점수는 서버가 연합·편·날짜·공격 성채를 정한다. 기기는 {종류, 이겼는가, 별}과 방어일 때 우리 성채만 보낸다. 점수 행에는 낼 때의 연합이 적힌다.
--   * 손님 몫: (주, 날짜, 섹터, 연합, 편)마다 한 칸, 최대 24점. 여덟 기둥 계산에서 '한 사람'으로 센다.
--   * 실시간 함대전: 같은 방 해시를 서로 다른 두 계정이 이긴 쪽/진 쪽으로 보고했을 때만 실시간 점수(승 6·패 3). 한쪽뿐이면 AI 판 점수(5/2).
--     같은 두 사람은 하루 한 번. 먼저 보고한 쪽은 AI 점수로 이미 적혔고 소급해 올리지 않는다.
--   * 이것은 한도가 걸린 명예 제도다. 결과 서명은 공개된 값의 해시라 서버는 이겼다는 말·별 수·넣었다는 자원을 확인할 길이 없다.
--     그래서 한도(하루 24·주말 48·가입 7일 안 12/24)와 여덟 기둥으로 묶는다. 사람이 한두 명뿐인 연합은 조작하는 한 계정에게서 지킬 방법이 없다.
--   * 읽기 규칙: 우리 연합의 숫자는 언제나 지금, 남의 숫자는 일요일 정오부터 판정까지 가리고(앞섬·뒤짐만) 먼 성채는 '어제 소식'(빛의 지연), 판정 결과는
--     점수를 낸 사람은 바로·나머지는 최대 10분 뒤. 닉네임 말고는 프로필을 읽지 않고 성채지기 말고는 계정 id 를 내보내지 않는다.
--   * 읽기 비용(2차 검토 R1-F2): 전황 읽기는 손님도 부르고 한도가 없다. 참가자 수에 비례해 느려지는 무거운 숫자(여덟 기둥의 '진짜' 합·정지 계정 걸러내기·
--     연합별 조종사 수·평시 선포 집계)만 한 줄짜리 어깨너머 표(szf_siege_snap)에 15초마다 한 번만 새로 만든다 — 낡은 것을 발견한 호출이
--     pg_try_advisory_xact_lock 으로 혼자 만들고, 못 잡은 호출은 기다리지도 다시 계산하지도 않고 옛 표를 쓴다. 가림(일요일 정오 · 먼 성채의 어제 소식 · 빛이 안 온
--     이어받기 · 우리 연합 숫자)은 표에 굽지 않고 읽을 때마다 사람별로 씌운다. 내 점수·내 투표·성채지기 닉네임(정지·오프라인 표시 포함)·판정 결과는 표를 거치지 않고
--     언제나 지금 값이다 — 그래서 새로 정지·오프라인 표시한 성채지기는 바로 가려진다. 공유 막대(우리 연합 것 포함)만 최대 15초 늦고, 판정·목표 얼리기와 같은
--     트랜잭션에서 표는 무효가 된다(판정은 표를 읽지 않고 언제나 직접 센다).
-- =====================================================================
begin;
-- 다시 올릴 때 손님·로그인 호출과 서로 기다리다 매달리지 않게: 5초 안에 잠금을 못 얻으면 전체를 취소한다(데이터는 그대로). 호출이 뜸한 시각에 올리면 된다.
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------
-- 0. 선행 조건 — 빛길 SQL 이 먼저 적용돼 있어야 한다
-- ---------------------------------------------------------------------
do $gate$
declare miss text := '';
begin
    if to_regclass('auth.users') is null then miss := miss || ' auth.users'; end if;
    if to_regclass('public.profiles') is null then miss := miss || ' public.profiles'; end if;
    if to_regclass('public.szf_clock') is null then miss := miss || ' szf_clock'; end if;
    if to_regclass('public.szf_pilots') is null then miss := miss || ' szf_pilots'; end if;
    if not exists (select 1 from pg_attribute where attrelid = to_regclass('public.szf_pilots') and attname in ('bloc_next', 'bloc_eff_week') and not attisdropped having count(*) = 2) then
        miss := miss || ' szf_pilots.bloc_next/bloc_eff_week';
    end if;
    if to_regprocedure('public.szf_now()') is null then miss := miss || ' szf_now()'; end if;
    if to_regprocedure('public.szf_day()') is null then miss := miss || ' szf_day()'; end if;
    if to_regprocedure('public.szf_week()') is null then miss := miss || ' szf_week()'; end if;
    if to_regprocedure('public.szf_kweek(integer)') is null then miss := miss || ' szf_kweek(int)'; end if;
    if to_regprocedure('public.szf_kseason(integer)') is null then miss := miss || ' szf_kseason(int)'; end if;
    if to_regprocedure('public.szf_kdow(integer)') is null then miss := miss || ' szf_kdow(int)'; end if;
    if to_regprocedure('public.szf_bloc_of(uuid)') is null then miss := miss || ' szf_bloc_of(uuid)'; end if;
    if to_regprocedure('public.szf_guard()') is null then miss := miss || ' szf_guard()'; end if;
    if to_regprocedure('public.szf_banned_of(uuid[])') is null then miss := miss || ' szf_banned_of(uuid[])'; end if;
    if to_regprocedure('public.szf_suspended(uuid)') is null then miss := miss || ' szf_suspended(uuid)'; end if;
    if to_regprocedure('public.szf_lag_seconds(integer,integer)') is null then miss := miss || ' szf_lag_seconds(int,int)'; end if;
    if miss <> '' then
        raise exception 'szf-siege: 빛길 SQL 이 먼저 적용돼 있어야 합니다. supabase/migrations/2026-12-10-frontier-social.sql 을 먼저 Run 한 뒤 이 파일을 다시 Run 하세요. 없는 것:%', miss;
    end if;
    -- 시계는 한 벌: 빛길의 시계가 성채전과 같은 상수(기준 월요일 20458 · 7일 · 4주)인지 값으로 확인한다
    if public.szf_kweek(20458) <> 0 or public.szf_kweek(20464) <> 0 or public.szf_kweek(20465) <> 1
       or public.szf_kseason(3) <> 0 or public.szf_kseason(4) <> 1 or public.szf_kdow(20463) <> 5 then
        raise exception 'szf-siege: 빛길 SQL 의 시계가 성채전의 시계(기준 월요일 20458 · 7일 · 4주)와 다릅니다. 빛길 SQL 을 최신판으로 다시 적용하세요.';
    end if;
end
$gate$;

-- ---------------------------------------------------------------------
-- 1. 표
-- ---------------------------------------------------------------------
-- 성채 4곳(섹터 2~5). owner null = 중립. 판정이 쓴다. 시즌 첫 주에는 읽는 쪽이 모두 중립으로 본다(szf_siege_owners).
create table if not exists public.szf_keep (
    sec        smallint primary key check (sec between 2 and 5),
    owner      text check (owner in ('commons', 'league', 'assembly', 'choir')),
    keeper_uid uuid references auth.users (id) on delete set null,
    preset     smallint not null default 1 check (preset between 0 and 2),
    since_week int
);
insert into public.szf_keep (sec) values (2), (3), (4), (5) on conflict (sec) do nothing;

-- 판정 표지(잠금과 늦은 쓰기 차단의 기준) · g = 그 주 G · w = 그 주 3점 이상 낸 계정 수 · support = 그 주 판정 때 사람이 가장 적은 연합(동률이면 null)
create table if not exists public.szf_siege_state (
    week      int primary key,
    judged_at timestamptz not null,
    g         int not null,
    w         int not null default 0,
    support   text check (support in ('commons', 'league', 'assembly', 'choir'))
);

-- 토요일 00:00 에 얼린 이번 주 목표(표는 그 뒤로 바뀌지 않는다)
create table if not exists public.szf_siege_target (
    week  int not null,
    bloc  text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    sec   smallint not null check (sec between 2 and 5),
    primary key (week, bloc)
);

-- 사람별 한도. 성채와 무관하게 하루 24 · 주말 48. bloc = 낸 때의 연합(주말 안에서는 바뀌지 않는다).
create table if not exists public.szf_siege_me (
    uid       uuid not null references auth.users (id) on delete cascade,
    week      int not null,
    kday      int not null,
    bloc      text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    pts       smallint not null default 0,        -- 함대전 + 비행 + 비축 (하루 한도 대상)
    fleet_n   smallint not null default 0,
    flight_n  smallint not null default 0,
    stock_pts smallint not null default 0,
    convoy    smallint not null default 0,        -- 비축선(주에 한 번, 한도와 별개)
    primary key (uid, week, kday)
);
do $ix$ begin if to_regclass('public.szf_siege_me_week_idx') is null then create index szf_siege_me_week_idx on public.szf_siege_me (week); end if; end $ix$;      -- 있으면 건드리지 않는다(표 잠금)

-- 여덟 기둥의 재료. 연합·편은 낼 때의 것(나중에 소속을 바꿔도 안 움직인다). 판정 뒤 4주가 지나면 지운다.
create table if not exists public.szf_siege_pts (
    week int not null,
    sec  smallint not null check (sec between 2 and 5),
    bloc text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    side text not null check (side in ('a', 'd')),
    uid  uuid not null references auth.users (id) on delete cascade,
    kday int not null,
    pts  int not null check (pts >= 0),
    primary key (week, sec, bloc, side, uid, kday)
);
do $ix$ begin if to_regclass('public.szf_siege_pts_uid_idx') is null then create index szf_siege_pts_uid_idx on public.szf_siege_pts (uid, week); end if; end $ix$;      -- 있으면 건드리지 않는다(표 잠금)

-- 손님 몫(여덟 기둥에서 한 사람으로 센다). 하루 6점 — 정체가 없는 입구라 로그인 한도(24)의 4분의 1 (검토 1차 F1: 계정 한도 위에 얹히는 몫이 너무 컸다)
create table if not exists public.szf_siege_guest (
    week int not null,
    kday int not null,
    sec  smallint not null check (sec between 2 and 5),
    bloc text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    side text not null check (side in ('a', 'd')),
    pts  int not null default 0 check (pts between 0 and 6),
    primary key (week, kday, sec, bloc, side)
);

-- 실시간 함대전 보고: 서로 다른 두 계정이 같은 방 해시로 승·패를 맞물려 보고해야 짝이 된다
create table if not exists public.szf_siege_live (
    week        int not null,
    kday        int not null,
    room_hash   text not null check (room_hash ~ '^[A-Za-z0-9_-]{6,64}$'),
    uid         uuid not null references auth.users (id) on delete cascade,
    won         boolean not null,
    paired_with uuid,
    primary key (week, kday, room_hash, uid)
);

create table if not exists public.szf_siege_vote (
    week int not null,
    uid  uuid not null references auth.users (id) on delete cascade,
    bloc text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    sec  smallint not null check (sec between 2 and 5),
    primary key (week, uid)
);

create table if not exists public.szf_siege_fort (
    week int not null,
    sec  smallint not null check (sec between 2 and 5),
    bloc text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    fort int not null default 0 check (fort >= 0),
    primary key (week, sec, bloc)
);

create table if not exists public.szf_siege_result (
    week           int not null,
    sec            smallint not null check (sec between 2 and 5),
    old_owner      text check (old_owner in ('commons', 'league', 'assembly', 'choir')),
    new_owner      text check (new_owner in ('commons', 'league', 'assembly', 'choir')),
    keeper_uid     uuid references auth.users (id) on delete set null,
    g              int not null,
    flipped        boolean not null,
    atk_bloc       text check (atk_bloc in ('commons', 'league', 'assembly', 'choir')),
    atk_milli      bigint not null default 0,
    def_milli      bigint not null default 0,
    garrison_milli bigint not null default 0,
    closed_at      timestamptz not null,
    primary key (week, sec)
);

create table if not exists public.szf_siege_claims (
    week int not null,
    uid  uuid not null references auth.users (id) on delete cascade,
    pods smallint not null,
    primary key (week, uid)
);

-- 성채 몫(하루 한 번)을 마지막으로 받은 날짜
create table if not exists public.szf_siege_share (
    uid  uuid primary key references auth.users (id) on delete cascade,
    kday int not null
);

-- 전황 어깨너머 표: 딱 한 행. 참가자 수에 비례하는 무거운 숫자(진짜 합 · 지금과 어제까지 두 벌)만 굽는다 — 가림은 읽을 때 씌운다.
--   valid/inv: 판정·목표 얼리기가 같은 트랜잭션에서 valid=false · inv+1 (만드는 중이던 호출이 낡은 세계를 덮어쓰지 못하게 inv 가 같을 때만 저장)
--   built_at: 실제 시계(clock_timestamp) — 시험용 시계(szf_clock)가 아니다 · ttl_ms: 15000 이 기본(0 이면 호출마다 새로 만든다 = 옛 동작)
--   week·kday·phase·targets·owners: 이 표가 그려진 세계 — 읽는 쪽의 세계와 하나라도 다르면 쓰지 않는다
create table if not exists public.szf_siege_snap (
    id       int primary key check (id = 1),
    valid    boolean not null default false,
    inv      bigint not null default 0,
    gen      bigint not null default 0,
    built_at timestamptz,
    ttl_ms   int not null default 15000 check (ttl_ms between 0 and 60000),
    week     int,
    kday     int,
    phase    text,
    targets  jsonb,
    owners   text[],
    data     jsonb not null default '{}'::jsonb
);
insert into public.szf_siege_snap (id) values (1) on conflict (id) do nothing;
do $ix$ begin if to_regclass('public.szf_siege_vote_wb_idx') is null then create index szf_siege_vote_wb_idx on public.szf_siege_vote (week, bloc, sec); end if; end $ix$;      -- 있으면 건드리지 않는다(표 잠금)

do $lock$
declare t text; v_oid regclass;
begin
    foreach t in array array['szf_keep', 'szf_siege_state', 'szf_siege_target', 'szf_siege_me', 'szf_siege_pts', 'szf_siege_guest',
        'szf_siege_live', 'szf_siege_vote', 'szf_siege_fort', 'szf_siege_result', 'szf_siege_claims', 'szf_siege_share', 'szf_siege_snap'] loop
        v_oid := format('public.%I', t)::regclass;
        -- alter/revoke 는 표마다 독점 잠금을 쥔다 — 이미 잠겨 있으면(다시 올리는 경우) 건드리지 않는다(살아 있는 호출과 교착이 나지 않게)
        if not (select c.relrowsecurity from pg_class c where c.oid = v_oid) then
            execute format('alter table public.%I enable row level security', t);
        end if;
        if exists (select 1 from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
                    where c.oid = v_oid and (a.grantee = 0 or a.grantee in (select r.oid from pg_roles r where r.rolname in ('anon', 'authenticated')))) then
            execute format('revoke all on table public.%I from public, anon, authenticated', t);
        end if;
    end loop;
end
$lock$;

-- ---------------------------------------------------------------------
-- 2. 순수 함수 — 기기의 SZFS 와 값이 같아야 한다(시험이 값으로 견준다). 클라이언트는 부르지 못한다(맨 아래 권한 구간).
-- ---------------------------------------------------------------------
create or replace function public.szf_siege_blocs() returns text[]
language sql immutable set search_path = public, pg_temp as $$
    select array['commons', 'league', 'assembly', 'choir']
$$;

-- 시즌 첫 주(주 % 4 = 0)
create or replace function public.szf_siege_is_reset(p_week int) returns boolean
language sql immutable set search_path = public, pg_temp as $$
    select (((p_week % 4) + 4) % 4) = 0
$$;

-- fnv1a32 (ASCII 전용 — 기기의 charCodeAt & 255 와 같다). 입력은 연합 id·숫자·'|' 뿐이다.
create or replace function public.szf_siege_fnv(p_s text) returns bigint
language plpgsql immutable set search_path = public, pg_temp as $$
declare h bigint := 2166136261; b bytea := convert_to(coalesce(p_s, ''), 'UTF8'); i int;
begin
    for i in 0 .. length(b) - 1 loop
        h := ((h # get_byte(b, i)) * 16777619) % 4294967296;
    end loop;
    return h;
end
$$;

-- 무인 함대 기본값(천분율). 공격 G×U(0, 1.8) · 방어 G×U(0.1, 0.5). 씨앗에 편 글자가 들어간다.
create or replace function public.szf_siege_drone(p_g int, p_week int, p_sec int, p_bloc text, p_side text) returns bigint
language plpgsql immutable set search_path = public, pg_temp as $$
declare h bigint; x0 bigint; x1 bigint; u bigint; lo int; hi int;
begin
    h := public.szf_siege_fnv('siege|' || p_week || '|' || p_sec || '|' || p_bloc || '|' || p_side);
    x0 := (h % 2147483646) + 1;
    x1 := (x0 * 48271) % 2147483647;
    u := x1 % 1001;
    if p_side = 'd' then lo := 100; hi := 500; else lo := 0; hi := 1800; end if;
    return p_g::bigint * (lo + ((hi - lo) * u) / 1000);
end
$$;

-- 여덟 기둥(1/√k) + 꼬리(아홉 번째부터의 점수 합, 240 까지) — 점수 배열 → 천분율
create or replace function public.szf_siege_score(p_pts int[]) returns bigint
language sql immutable set search_path = public, pg_temp as $$
    with r as (select v, row_number() over (order by v desc) as rn from unnest(coalesce(p_pts, '{}'::int[])) v where v >= 1)
    select coalesce(sum(case when rn <= 8 then v::bigint * (array[1000, 707, 577, 500, 447, 408, 378, 354])[rn::int] end), 0)
         + 100 * least(coalesce(sum(case when rn > 8 then v::bigint end), 0), 240)
      from r
$$;

create or replace function public.szf_siege_catchup(p_leader int, p_ours int) returns int
language plpgsql immutable set search_path = public, pg_temp as $$
declare d int := greatest(0, least(4, coalesce(p_leader, 0))) - greatest(0, least(4, coalesce(p_ours, 0)));
begin
    return case when d <= 0 then 0 else least(360, 120 * d) end;
end
$$;

-- 곱셈 뒤 나눗셈은 내림(양수)
create or replace function public.szf_siege_mul(p_x bigint, p_c int) returns bigint
language sql immutable set search_path = public, pg_temp as $$
    select (p_x * (1000 + p_c)) / 1000
$$;

create or replace function public.szf_siege_g(p_w int) returns int
language sql immutable set search_path = public, pg_temp as $$
    select greatest(12, least(30, 2 * coalesce(p_w, 0)))
$$;

create or replace function public.szf_siege_fortcap(p_g int) returns int
language sql immutable set search_path = public, pg_temp as $$
    select (400 * p_g + 500) / 1000
$$;

-- 수비대(천분율). 중립 1.6G · 가진 성채 round(1.1G·f) + 보강. 보강은 round(0.4G)를 넘지 못한다.
create or replace function public.szf_siege_garrison(p_g int, p_owned boolean, p_held int, p_fort int) returns bigint
language plpgsql immutable set search_path = public, pg_temp as $$
declare g int := greatest(1, least(10000, coalesce(p_g, 12))); held int; f int; pts bigint; fort int;
begin
    if not coalesce(p_owned, false) then return g::bigint * 1600; end if;
    held := greatest(1, least(4, coalesce(p_held, 1)));
    f := greatest(400, 1000 - 150 * (held - 1));
    pts := (1100::bigint * g * f + 500000) / 1000000;
    fort := greatest(0, least(public.szf_siege_fortcap(g), coalesce(p_fort, 0)));
    return (pts + fort) * 1000;
end
$$;

-- 자동 목표: 남의 성채를 섹터 순으로 놓고 (연합 번호 + 주 번호) mod n 번째. 시즌 첫 주는 지난 시즌 주인을 보지 않는다. owners[1..4] = 섹터 2..5
create or replace function public.szf_siege_auto(p_week int, p_bi int, p_owners text[]) returns int
language plpgsql immutable set search_path = public, pg_temp as $$
declare b text := (public.szf_siege_blocs())[p_bi + 1]; lst int[] := '{}'; s int; o text; n int;
begin
    if b is null then return null; end if;
    for s in 2 .. 5 loop
        o := case when public.szf_siege_is_reset(p_week) then null else nullif(p_owners[s - 1], '') end;
        if o is distinct from b then lst := lst || s; end if;
    end loop;
    n := coalesce(cardinality(lst), 0);
    if n = 0 then return null; end if;
    return lst[((((p_bi + p_week) % n) + n) % n) + 1];
end
$$;

-- 목표 고르기: 가진 곳이 아닌 곳 중 표가 가장 많은 곳. 표가 같으면 더 약한 쪽(중립 → 수비대가 낮은 쪽 → 해시). 표가 없으면 자동 목표.
create or replace function public.szf_siege_pick(p_week int, p_bi int, p_owners text[], p_votes int[], p_gar bigint[]) returns int
language plpgsql immutable set search_path = public, pg_temp as $$
declare b text := (public.szf_siege_blocs())[p_bi + 1]; auto int; res int;
begin
    auto := public.szf_siege_auto(p_week, p_bi, p_owners);
    if auto is null or public.szf_siege_is_reset(p_week) then return auto; end if;
    select s into res
      from generate_series(2, 5) s
     where nullif(p_owners[s - 1], '') is distinct from b and coalesce(p_votes[s - 1], 0) > 0
     order by -coalesce(p_votes[s - 1], 0), (case when nullif(p_owners[s - 1], '') is null then 0 else 1 end), coalesce(p_gar[s - 1], 0),
              public.szf_siege_fnv('siege|vote|' || p_week || '|' || b || '|' || s)
     limit 1;
    return coalesce(res, auto);
end
$$;

-- 연합별 가진 성채 수 (연합 순서 = szf_siege_blocs)
create or replace function public.szf_siege_held(p_owners text[]) returns int[]
language sql immutable set search_path = public, pg_temp as $$
    select array(select (select count(*)::int from unnest(p_owners) o where o = b.b) from unnest(public.szf_siege_blocs()) with ordinality as b (b, i) order by b.i)
$$;

-- 한 편의 점수(천분율) = (무인 함대 + 사람 점수) × (1 + 따라잡기)
create or replace function public.szf_siege_side(p_g int, p_week int, p_sec int, p_bloc text, p_side text, p_pillars bigint, p_leader int, p_held int) returns bigint
language sql immutable set search_path = public, pg_temp as $$
    select public.szf_siege_mul(public.szf_siege_drone(p_g, p_week, p_sec, p_bloc, p_side) + coalesce(p_pillars, 0), public.szf_siege_catchup(p_leader, p_held))
$$;

-- ---------------------------------------------------------------------
-- 3. 시계 도우미 (빛길의 szf_now·szf_day·szf_week 위에서). 관제 시각 = 한국 시각 고정(32400 · 20458 · 7 · 4).
--    한 주 안의 위치(inweek, 초): 월 00:00 = 0 · 토 00:00 = 432000 · 일 12:00 = 561600 · 일 22:00 = 597600 · 다음 월 00:00 = 604800
-- ---------------------------------------------------------------------
create or replace function public.szf_siege_inweek() returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
    select extract(epoch from public.szf_now())::numeric + 32400 - (20458 + 7 * public.szf_week())::numeric * 86400
$$;

create or replace function public.szf_siege_phase_of(p_inweek numeric) returns text
language sql immutable set search_path = public, pg_temp as $$
    select case when p_inweek < 432000 then 'peace' when p_inweek < 597600 then 'siege' else 'judged' end
$$;

create or replace function public.szf_siege_phase() returns text
language sql stable security definer set search_path = public, pg_temp as $$
    select public.szf_siege_phase_of(public.szf_siege_inweek())
$$;

-- 판정 시각(그 주 일요일 22:00)
create or replace function public.szf_siege_judge_ts(p_week int) returns timestamptz
language sql immutable set search_path = public, pg_temp as $$
    select to_timestamp(((20458 + 7 * p_week)::numeric * 86400) - 32400 + 6 * 86400 + 79200)
$$;

-- 판정 시각이 이미 지난 가장 큰 주(없으면 -1 이하)
create or replace function public.szf_siege_last_due() returns int
language sql stable security definer set search_path = public, pg_temp as $$
    select case when public.szf_siege_inweek() >= 597600 then public.szf_week() else public.szf_week() - 1 end
$$;

create or replace function public.szf_siege_lockkey() returns bigint
language sql immutable set search_path = public, pg_temp as $$
    select hashtextextended('szf_siege_judge', 12)
$$;

-- ---------------------------------------------------------------------
-- 4. 읽기·검사 도우미
-- ---------------------------------------------------------------------
-- 프로필을 마친 계정만 센다(칸이 없는 DB 에서는 프로필 행이 있는 것으로 갈음). 정지(멀티)된 계정은 막는다.
create or replace function public.szf_siege_need(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v boolean;
begin
    if exists (select 1 from pg_attribute where attrelid = to_regclass('public.profiles') and attname = 'profile_complete' and not attisdropped) then
        execute 'select coalesce(profile_complete, false) from public.profiles where id = $1' into v using p_user;
        if v is not true then raise exception 'szf:no_profile'; end if;
    else
        perform public.szf_need_profile(p_user);
    end if;
    if public.szf_suspended(p_user) then raise exception 'szf:suspended'; end if;
end
$$;

-- 가입 7일이 안 된 계정인가(profiles.created_at). 칸이 없으면 아님.
create or replace function public.szf_siege_new_acct(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v timestamptz;
begin
    if not exists (select 1 from pg_attribute where attrelid = to_regclass('public.profiles') and attname = 'created_at' and not attisdropped) then
        return false;
    end if;
    execute 'select created_at from public.profiles where id = $1' into v using p_user;
    return v is not null and public.szf_now() - v < interval '7 days';
end
$$;

-- 그 주의 '효력 있는' 주인(섹터 2~5). 시즌 첫 주이거나 마지막 판정이 다른 시즌이면 모두 중립.
-- 단 그 주 판정이 이미 끝났으면(판정 표지가 있으면) 판정이 쓴 keep 표가 곧 주인이다 — 시즌 첫 주의 판정~월요일 00:00 두 시간에도 새 주인이 보인다(검토 2차 F4).
-- 판정(judge_week)은 표지를 맨 끝에 쓰므로 판정 중에는 여전히 '중립에서 시작'으로 읽는다.
create or replace function public.szf_siege_owners(p_week int) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m int; o text[];
begin
    select max(s.week) into m from public.szf_siege_state s;
    if (public.szf_siege_is_reset(p_week) or (m is not null and public.szf_kseason(m) <> public.szf_kseason(p_week)))
       and not exists (select 1 from public.szf_siege_state s2 where s2.week = p_week) then
        return array[null, null, null, null]::text[];
    end if;
    select array_agg(k.owner order by k.sec) into o from public.szf_keep k;
    return coalesce(o, array[null, null, null, null]::text[]);
end
$$;

-- 성채지기 이름을 가려야 하는 계정: 정지된 계정 + '오프라인으로 표시'(manual_status = 'offline')를 고른 계정. 칸이 없는 DB 에서는 있는 칸만 본다.
-- 오프라인 표시를 고른 사람이 이번 주 가장 많이 냈다는 사실이 익명 읽기로 새면 안 된다(검토 1차 F3). 프로필은 이 함수 안에서만 읽는다.
create or replace function public.szf_siege_quiet_of(p_uids uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r uuid[] := public.szf_banned_of(p_uids); o uuid[] := '{}'::uuid[];
begin
    if p_uids is null or cardinality(p_uids) = 0 then return r; end if;
    if exists (select 1 from pg_attribute where attrelid = to_regclass('public.profiles') and attname = 'manual_status' and not attisdropped) then
        execute 'select coalesce(array_agg(id), ''{}''::uuid[]) from public.profiles where id = any($1) and manual_status = ''offline''' into o using p_uids;
    end if;
    return r || o;
end
$$;

-- 이 사람에게 아직 '빛이 안 온' 성채인가: 마지막 판정에서 주인이 바뀐 성채이고, 그 주에 점수를 낸 사람이 아니며, 판정 시각 + min(10분, 그 섹터까지의 지연) 전이다.
-- p_uid null(손님)은 섹터 1·점수 없음으로 본다. 보기(view)·성채 몫이 같은 기준을 쓴다.
create or replace function public.szf_siege_pend(p_uid uuid, p_sec int) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m int; st public.szf_siege_state; res public.szf_siege_result; vsec int;
begin
    select max(x.week) into m from public.szf_siege_state x;
    if m is null then return false; end if;
    select * into st from public.szf_siege_state x where x.week = m;
    select * into res from public.szf_siege_result r where r.week = m and r.sec = p_sec;
    if res.week is null or not res.flipped then return false; end if;
    if p_uid is not null then
        if exists (select 1 from public.szf_siege_me x where x.uid = p_uid and x.week = m) then return false; end if;
        select z.sec into vsec from public.szf_pilots z where z.uid = p_uid;
    end if;
    return public.szf_now() < st.judged_at + make_interval(secs => least(600, public.szf_lag_seconds(vsec, p_sec)));
end
$$;

-- 이 사람이 읽을 수 있는 주인(섹터 2~5): 효력 있는 주인에서 '빛이 안 온' 성채만 옛 주인으로 되돌린다.
create or replace function public.szf_siege_owners_for(p_uid uuid, p_week int) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare o text[] := public.szf_siege_owners(p_week); s int;
begin
    for s in 2 .. 5 loop
        if public.szf_siege_pend(p_uid, s) then
            o[s - 1] := (select r.old_owner from public.szf_siege_result r where r.week = (select max(x.week) from public.szf_siege_state x) and r.sec = s);
        end if;
    end loop;
    return o;
end
$$;

-- 그 주의 G: 지난주 판정 표지의 W 로. 지난주가 판정 안 됐으면 모른다 = 12.
create or replace function public.szf_siege_g_for(p_week int) returns int
language sql stable security definer set search_path = public, pg_temp as $$
    select public.szf_siege_g((select s.w from public.szf_siege_state s where s.week = p_week - 1))
$$;

-- 한 칸(주·섹터·연합·편)의 여덟 기둥 점수(천분율). 손님 몫은 한 사람. p_maxday 가 있으면 그 날짜까지의 행만(남의 먼 성채 '어제 소식').
create or replace function public.szf_siege_pillars(p_week int, p_sec int, p_bloc text, p_side text, p_maxday int default null, p_ban uuid[] default '{}')
returns bigint language sql stable security definer set search_path = public, pg_temp as $$
    with per as (
        select sum(x.pts)::bigint as s
          from public.szf_siege_pts x
         where x.week = p_week and x.sec = p_sec and x.bloc = p_bloc and x.side = p_side
           and (p_maxday is null or x.kday <= p_maxday) and not (x.uid = any(coalesce(p_ban, '{}'::uuid[])))
         group by x.uid
        union all
        select sum(g.pts)::bigint
          from public.szf_siege_guest g
         where g.week = p_week and g.sec = p_sec and g.bloc = p_bloc and g.side = p_side and (p_maxday is null or g.kday <= p_maxday)),
    r as (select per.s, row_number() over (order by per.s desc) as rn from per where per.s >= 1)
    select coalesce(sum(case when r.rn <= 8 then r.s * (array[1000, 707, 577, 500, 447, 408, 378, 354])[r.rn::int] end), 0)
         + 100 * least(coalesce(sum(case when r.rn > 8 then r.s end), 0), 240)
      from r
$$;

-- 한 연합의 이번 주 목표(표 + 자동). 얼리기와 읽기가 같은 계산을 쓴다.
create or replace function public.szf_siege_pick_for(p_week int, p_bloc text) returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
    v_owners text[] := public.szf_siege_owners(p_week); v_g int := public.szf_siege_g_for(p_week);
    v_held int[]; v_gar bigint[] := '{}'; v_votes int[]; s int; o text; bi int := array_position(public.szf_siege_blocs(), p_bloc) - 1; v_vban uuid[];
begin
    if bi is null then return null; end if;
    v_vban := public.szf_banned_of(array(select z.uid from public.szf_siege_vote z where z.week = p_week and z.bloc = p_bloc));   -- 정지된 계정의 표는 세지 않는다(검토 1차 F6)
    v_held := public.szf_siege_held(v_owners);
    for s in 2 .. 5 loop
        o := v_owners[s - 1];
        v_gar := v_gar || case when o is null then v_g::bigint * 1600
            else public.szf_siege_garrison(v_g, true, v_held[array_position(public.szf_siege_blocs(), o)],
                     coalesce((select f.fort from public.szf_siege_fort f where f.week = p_week and f.sec = s and f.bloc = o), 0)) end;
    end loop;
    v_votes := array(select count(v.uid)::int from generate_series(2, 5) s2
                       left join public.szf_siege_vote v on v.week = p_week and v.bloc = p_bloc and v.sec = s2 and not (v.uid = any(v_vban)) group by s2 order by s2);
    return public.szf_siege_pick(p_week, bi, v_owners, v_votes, v_gar);
end
$$;

-- ---------------------------------------------------------------------
-- 4b. 전황 어깨너머 표(szf_siege_snap) — 읽기 비용의 상한. 사람별 가림은 여기 굽지 않는다.
-- ---------------------------------------------------------------------
create or replace function public.szf_siege_snap_lockkey() returns bigint
language sql immutable set search_path = public, pg_temp as $$
    select hashtextextended('szf_siege_snap', 13)
$$;

-- 표를 무효로 만든다. 판정(judge_week)과 목표 얼리기(freeze)가 자기 트랜잭션 안에서 부른다 — 둘이 커밋되는 순간 낡은 표는 없다.
-- inv 가 오르므로, 무효화 전에 만들기 시작한 호출이 늦게 끝나도 낡은 세계를 표에 덮어쓰지 못한다(szf_siege_snap_get 의 'inv = v_inv').
create or replace function public.szf_siege_snap_inval() returns void
language sql volatile security definer set search_path = public, pg_temp as $$
    update public.szf_siege_snap set valid = false, inv = inv + 1 where id = 1
$$;

-- 표의 한 칸: 여덟 기둥의 진짜 합(천분율). p_lag 가 true 면 '어제까지' 값. 키 = 'a:섹터:연합'(공격) · 'd:섹터'(그 성채 주인의 수비)
create or replace function public.szf_siege_snap_p(p_snap jsonb, p_key text, p_lag boolean) returns bigint
language sql immutable set search_path = public, pg_temp as $$
    select (p_snap #>> array['p', p_key, case when p_lag then '1' else '0' end])::bigint
$$;

-- 이 표가 지금 세계에 맞는가(주·날짜·단계·얼린 목표·효력 있는 주인이 같다)와 아직 신선한가(ttl 이내)
create or replace function public.szf_siege_snap_fits(p_s public.szf_siege_snap, p_week int, p_kday int, p_phase text, p_targets jsonb, p_owners text[], p_need_fresh boolean)
returns boolean language sql volatile set search_path = public, pg_temp as $$
    select coalesce(p_s.valid and p_s.week = p_week and p_s.kday = p_kday and p_s.phase = p_phase
                    and p_s.targets is not distinct from p_targets and p_s.owners is not distinct from p_owners
                    and (not p_need_fresh or clock_timestamp() - p_s.built_at < make_interval(secs => p_s.ttl_ms / 1000.0)), false)
$$;

-- 무거운 숫자를 처음부터 센다(표를 만드는 호출 · 표를 못 쓰는 호출이 부른다). 정지 계정은 뺀다. 사람별 가림 없는 '진짜' 값이다.
--   siege 단계: 이번 주 얼린 목표마다 공격 · 그 성채 주인의 수비 — 지금까지(0)와 어제까지(1) 두 벌 / peace 단계: 연합별 임시 목표(선포 집계) / 둘 다: 사람이 가장 적은 연합
create or replace function public.szf_siege_snap_build(p_week int, p_kday int, p_phase text, p_targets jsonb, p_owners text[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
    v_blocs text[] := public.szf_siege_blocs(); v_ban uuid[]; p jsonb := '{}'::jsonb; pk jsonb := '{}'::jsonb; s int; bi int; b text; o text; maxd int := p_kday - 1;
begin
    if p_phase = 'siege' then
        v_ban := public.szf_banned_of(array(select distinct x.uid from public.szf_siege_pts x where x.week = p_week));
        for s in 2 .. 5 loop
            o := p_owners[s - 1];
            for bi in 1 .. 4 loop
                b := v_blocs[bi];
                if b is distinct from o and (p_targets ->> b) = s::text then
                    p := p || jsonb_build_object('a:' || s || ':' || b, jsonb_build_array(
                        public.szf_siege_pillars(p_week, s, b, 'a', null, v_ban), public.szf_siege_pillars(p_week, s, b, 'a', maxd, v_ban)));
                end if;
            end loop;
            if o is not null then
                p := p || jsonb_build_object('d:' || s, jsonb_build_array(
                    public.szf_siege_pillars(p_week, s, o, 'd', null, v_ban), public.szf_siege_pillars(p_week, s, o, 'd', maxd, v_ban)));
            end if;
        end loop;
    elsif p_phase = 'peace' then
        for bi in 1 .. 4 loop pk := pk || jsonb_build_object(v_blocs[bi], public.szf_siege_pick_for(p_week, v_blocs[bi])); end loop;
    end if;
    return jsonb_build_object('support', public.szf_siege_support_now(), 'pick', pk, 'p', p);
end
$$;

-- 표를 돌려준다. 신선하면 한 번 읽고 끝(PK 한 줄). 낡았으면 pg_try_advisory_xact_lock 을 잡은 호출 하나만 새로 만들어 저장하고,
-- 못 잡은 호출은 기다리지도 다시 계산하지도 않는다(구조가 맞는 옛 표를 쓴다). 구조가 안 맞거나 무효화된 표는 쓰지 않는다 — 그 호출만 직접 센다(저장 없음).
-- 잠금을 잡은 뒤에는 표를 한 번 더 읽는다: 내가 기다리는 사이 다른 호출이 이미 새로 만들었으면 그것을 쓴다(15초 안에 두 번 만들지 않는다).
create or replace function public.szf_siege_snap_get(p_week int, p_kday int, p_phase text, p_targets jsonb, p_owners text[]) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare s public.szf_siege_snap; d jsonb; v_inv bigint;
begin
    select * into s from public.szf_siege_snap z where z.id = 1;
    if public.szf_siege_snap_fits(s, p_week, p_kday, p_phase, p_targets, p_owners, true) then return s.data; end if;
    if pg_try_advisory_xact_lock(public.szf_siege_snap_lockkey()) then
        select * into s from public.szf_siege_snap z where z.id = 1;
        if public.szf_siege_snap_fits(s, p_week, p_kday, p_phase, p_targets, p_owners, true) then return s.data; end if;
        v_inv := s.inv;
        d := public.szf_siege_snap_build(p_week, p_kday, p_phase, p_targets, p_owners);
        update public.szf_siege_snap set valid = true, gen = gen + 1, built_at = clock_timestamp(), week = p_week, kday = p_kday, phase = p_phase,
               targets = p_targets, owners = p_owners, data = d
         where id = 1 and inv = v_inv;
        return d;
    end if;
    if public.szf_siege_snap_fits(s, p_week, p_kday, p_phase, p_targets, p_owners, false) then return s.data; end if;
    return public.szf_siege_snap_build(p_week, p_kday, p_phase, p_targets, p_owners);
end
$$;

-- 토요일 00:00 에 목표를 얼린다(처음 부른 호출이 한다 — 표·보강은 평시에만 바뀌므로 언제 얼려도 같다). 이미 얼었으면 그대로.
create or replace function public.szf_siege_freeze(p_week int) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare bi int; b text; t int;
begin
    if exists (select 1 from public.szf_siege_target x where x.week = p_week) then return; end if;
    for bi in 0 .. 3 loop
        b := (public.szf_siege_blocs())[bi + 1];
        t := public.szf_siege_pick_for(p_week, b);
        if t is not null then
            insert into public.szf_siege_target (week, bloc, sec) values (p_week, b, t) on conflict do nothing;
        end if;
    end loop;
    perform public.szf_siege_snap_inval();      -- 목표가 얼었다 — 같은 트랜잭션에서 어깨너머 표를 무효로
end
$$;

-- ---------------------------------------------------------------------
-- 5. 판정 · 청소
-- ---------------------------------------------------------------------
-- 기회 청소(pg_cron 없이): 판정이 돌 때마다, 그리고 쓰기 호출 일부에서 돈다. 표마다 한 번에 최대 2000행.
--   점수 행 = 판정된 4주만(그보다 옛 것은 지운다) · 개인 한도 행 = 8주 · 목표·표·보강·손님·실시간 = 8주 · 판정 결과·표지·수령 = 13주
create or replace function public.szf_siege_housekeep() returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare m int;
begin
    select max(s.week) into m from public.szf_siege_state s;
    if m is null then return; end if;
    delete from public.szf_siege_pts where (week, sec, bloc, side, uid, kday) in
        (select x.week, x.sec, x.bloc, x.side, x.uid, x.kday from public.szf_siege_pts x where x.week < m - 3 limit 2000);
    delete from public.szf_siege_me where (uid, week, kday) in
        (select x.uid, x.week, x.kday from public.szf_siege_me x where x.week < m - 7 limit 2000);
    delete from public.szf_siege_guest where (week, kday, sec, bloc, side) in
        (select x.week, x.kday, x.sec, x.bloc, x.side from public.szf_siege_guest x where x.week < m - 7 limit 2000);
    delete from public.szf_siege_live where (week, kday, room_hash, uid) in
        (select x.week, x.kday, x.room_hash, x.uid from public.szf_siege_live x where x.week < m - 7 limit 2000);
    delete from public.szf_siege_vote where (week, uid) in (select x.week, x.uid from public.szf_siege_vote x where x.week < m - 7 limit 2000);
    delete from public.szf_siege_target where (week, bloc) in (select x.week, x.bloc from public.szf_siege_target x where x.week < m - 7 limit 2000);
    delete from public.szf_siege_fort where (week, sec, bloc) in (select x.week, x.sec, x.bloc from public.szf_siege_fort x where x.week < m - 7 limit 2000);
    delete from public.szf_siege_result where (week, sec) in (select x.week, x.sec from public.szf_siege_result x where x.week < m - 12 limit 2000);
    delete from public.szf_siege_claims where (week, uid) in (select x.week, x.uid from public.szf_siege_claims x where x.week < m - 12 limit 2000);
    delete from public.szf_siege_state where week in (select x.week from public.szf_siege_state x where x.week < m - 12 limit 2000);
    delete from public.szf_siege_share where uid in (select x.uid from public.szf_siege_share x where x.kday < public.szf_day() - 60 limit 2000);
end
$$;

-- 사람이 가장 적은 연합(연합 순서대로 센 조종사 수 → 한 연합, 동률이면 null). 순수 함수라 자가 시험이 값으로 견준다.
create or replace function public.szf_siege_support_of(p_counts int[]) returns text
language sql immutable set search_path = public, pg_temp as $$
    with c as (select b.b, coalesce(p_counts[b.i::int], 0) as n from unnest(public.szf_siege_blocs()) with ordinality as b (b, i)),
         m as (select min(c.n) as mn from c)
    select case when (select count(*) from c, m where c.n = m.mn) = 1 then (select c.b from c, m where c.n = m.mn) end
$$;

-- 지금 사람이 가장 적은 연합(등록한 조종사 수 기준) — 참가 포드 +1 의 기준이고 고르기 화면의 '지원 요청' 표식이다
create or replace function public.szf_siege_support_now() returns text
language sql stable security definer set search_path = public, pg_temp as $$
    select public.szf_siege_support_of(array(
        select (select count(*)::int from public.szf_pilots z where z.bloc = b.b) from unnest(public.szf_siege_blocs()) with ordinality as b (b, i) order by b.i))
$$;

-- 도전자 비교(순수): 공격 점수가 높은 쪽 · 같으면 ① 성채를 덜 가진 쪽 ② 'siege|tie|주|섹터|연합' 해시가 작은 쪽. 모두 같으면 먼저 온 쪽이 남는다(false).
create or replace function public.szf_siege_chal_better(p_atk bigint, p_held int, p_tie bigint, p_c_atk bigint, p_c_held int, p_c_tie bigint) returns boolean
language sql immutable set search_path = public, pg_temp as $$
    select p_atk > p_c_atk or (p_atk = p_c_atk and (p_held < p_c_held or (p_held = p_c_held and p_tie < p_c_tie)))
$$;

-- 한 주를 판정한다(SZFS.judgeWeek 와 같은 식). 잠금을 쥔 szf_siege_tick 만 부른다.
create or replace function public.szf_siege_judge_week(p_week int) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
    v_blocs text[] := public.szf_siege_blocs(); v_owners text[]; v_held int[]; v_leader int := 0; v_g int; v_ban uuid[];
    v_now timestamptz := public.szf_siege_judge_ts(p_week);     -- 표시하는 판정 시각 = 예정된 시각(첫 호출이 월요일 아침에 와도 빛의 지연 10분은 22:00 부터 센다)
    s int; bi int; b text; v_own text; oi int;
    chal text; chal_bi int; chal_atk bigint; atk bigint; gar bigint; def bigint; fort int; flipped boolean;
    new_owner text; new_since int; new_keeper uuid; new_preset int; kp public.szf_keep;
    v_w int; v_support text; v_wban uuid[];
begin
    v_owners := public.szf_siege_owners(p_week);
    v_g := public.szf_siege_g_for(p_week);
    perform public.szf_siege_freeze(p_week);
    v_held := public.szf_siege_held(v_owners);
    for bi in 1 .. 4 loop v_leader := greatest(v_leader, v_held[bi]); end loop;
    v_ban := public.szf_banned_of(array(select distinct x.uid from public.szf_siege_pts x where x.week = p_week));
    for s in 2 .. 5 loop
        v_own := v_owners[s - 1]; oi := case when v_own is null then null else array_position(v_blocs, v_own) end;
        chal := null; chal_bi := null; chal_atk := 0;
        for bi in 1 .. 4 loop
            b := v_blocs[bi];
            if b is distinct from v_own and exists (select 1 from public.szf_siege_target t where t.week = p_week and t.bloc = b and t.sec = s) then
                atk := public.szf_siege_side(v_g, p_week, s, b, 'a', public.szf_siege_pillars(p_week, s, b, 'a', null, v_ban), v_leader, v_held[bi]);
                if chal is null or public.szf_siege_chal_better(atk, v_held[bi], public.szf_siege_fnv('siege|tie|' || p_week || '|' || s || '|' || b),
                                                              chal_atk, v_held[chal_bi], public.szf_siege_fnv('siege|tie|' || p_week || '|' || s || '|' || chal)) then
                    chal := b; chal_bi := bi; chal_atk := atk;
                end if;
            end if;
        end loop;
        fort := case when v_own is null then 0
                     else coalesce((select f.fort from public.szf_siege_fort f where f.week = p_week and f.sec = s and f.bloc = v_own), 0) end;
        gar := public.szf_siege_garrison(v_g, v_own is not null, case when oi is null then 0 else v_held[oi] end, fort);
        def := gar + case when v_own is null then 0
                          else public.szf_siege_side(v_g, p_week, s, v_own, 'd', public.szf_siege_pillars(p_week, s, v_own, 'd', null, v_ban), v_leader, v_held[oi]) end;
        flipped := chal is not null and chal_atk > def;
        select * into kp from public.szf_keep k where k.sec = s;
        if flipped then
            new_owner := chal; new_since := p_week; new_preset := 1;
            select x.uid into new_keeper from public.szf_siege_pts x
             where x.week = p_week and x.sec = s and x.bloc = chal and x.side = 'a' and not (x.uid = any(v_ban))
             group by x.uid order by sum(x.pts) desc, x.uid limit 1;
        elsif v_own is not null then
            new_owner := v_own; new_since := kp.since_week; new_preset := kp.preset;
            select x.uid into new_keeper from public.szf_siege_pts x
             where x.week = p_week and x.sec = s and x.bloc = v_own and x.side = 'd' and not (x.uid = any(v_ban))
             group by x.uid order by sum(x.pts) desc, x.uid limit 1;
            new_keeper := coalesce(new_keeper, kp.keeper_uid);
        else
            new_owner := null; new_since := null; new_preset := 1; new_keeper := null;
        end if;
        update public.szf_keep set owner = new_owner, keeper_uid = new_keeper, preset = new_preset, since_week = new_since where sec = s;
        insert into public.szf_siege_result (week, sec, old_owner, new_owner, keeper_uid, g, flipped, atk_bloc, atk_milli, def_milli, garrison_milli, closed_at)
            values (p_week, s, v_own, new_owner, new_keeper, v_g, flipped, chal, chal_atk, def, gar, v_now);
    end loop;
    -- W(다음 주 G 의 재료): 3점 이상 낸 계정 수. 정지된 계정은 세지 않는다(여덟 기둥에서 빼는 것과 같은 기준, 검토 2차 F7)
    v_wban := public.szf_banned_of(array(select distinct x.uid from public.szf_siege_me x where x.week = p_week));
    select count(*)::int into v_w from (select x.uid from public.szf_siege_me x where x.week = p_week and not (x.uid = any(v_wban))
                                         group by x.uid having sum(x.pts) + sum(x.convoy) >= 3) q;
    v_support := public.szf_siege_support_now();
    insert into public.szf_siege_state (week, judged_at, g, w, support) values (p_week, v_now, v_g, v_w, v_support);
    perform public.szf_siege_snap_inval();      -- 판정이 끝났다 — 같은 트랜잭션에서 어깨너머 표를 무효로(주인·수비대·G 가 바뀐다)
end
$$;

-- 판정 시각이 지난 주를 오래된 주부터 차례로 채운다(SZFS.advance 와 같은 길: 한 시즌 안에서는 건너뛰지 않고, 시즌이 바뀌면 새 시즌 첫 주로 건너뛴다).
-- 그리고 토·일이면 이번 주 목표를 얼린다. 읽기 호출도 부른다(멱등). 판정할 것이 없으면 잠금 없이 끝난다.
create or replace function public.szf_siege_tick() returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_due int := public.szf_siege_last_due(); v_m int; v_start int; v_from int; k int; v_week int;
begin
    if v_due >= 0 then
        select max(s.week) into v_m from public.szf_siege_state s;
        if v_m is null or v_m < v_due then
            perform pg_advisory_xact_lock(public.szf_siege_lockkey());
            select max(s.week) into v_m from public.szf_siege_state s;     -- 잠금을 기다리는 사이 다른 호출이 끝냈을 수 있다
            if v_m is null or v_m < v_due then
                v_start := v_due - (v_due % 4);
                v_from := case when v_m is null then v_start else v_m + 1 end;
                if v_m is not null and v_from < v_start then
                    for k in v_from .. (public.szf_kseason(v_m) + 1) * 4 - 1 loop
                        perform public.szf_siege_judge_week(k);
                    end loop;
                    v_from := v_start;
                end if;
                for k in v_from .. v_due loop
                    perform public.szf_siege_judge_week(k);
                end loop;
                perform public.szf_siege_housekeep();
            end if;
        end if;
    end if;
    v_week := public.szf_week();
    if v_week >= 0 and public.szf_siege_phase() <> 'peace' then
        perform public.szf_siege_freeze(v_week);
    end if;
end
$$;

-- ---------------------------------------------------------------------
-- 6. RPC (클라이언트가 부르는 것). 실패 = raise exception 'szf:<코드>'
--    쓰기는 szf_guard()(로그인 · 정지 · 분당 30회)로 시작한다. 한도에 닿으면 예외로 끝난다(성공한 쓰기만 센다).
-- ---------------------------------------------------------------------

-- 점수를 적는다. 서버가 연합(지금의 내 연합) · 날짜(지금) · 공격일 때의 성채(얼린 목표)를 정하고, 기기는 {종류, 이겼는가, 별}과
-- 방어일 때 우리 성채만 보낸다.
--   p_kind  fleet · fleet_live(p_room 필수) · flight · stock(p_stars = 넣은 비축 점수 0..6) · convoy(p_stars = 비축선 칸 0..5, 주에 한 번)
--   p_stars flight 의 별 0..3
-- 돌려주는 값: {pts_added, pts_today, pts_week, bloc, live, capped, reason}
-- 오류: szf:bad_arg · szf:no_profile · szf:suspended · szf:not_window(평시) · szf:closed(판정 뒤) · szf:not_pledged · szf:not_target · szf:cap(한 점도 못 더함)
create or replace function public.szf_siege_add(p_side text, p_sec int, p_kind text, p_won boolean default null, p_stars int default 0, p_room text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
    me uuid; wk int; v_kday int; v_phase text; v_bloc text; v_target int; v_new boolean; v_day_cap int; v_wk_cap int;
    r public.szf_siege_me; wk_play int; wk_stock int; wk_conv int; raw int := 0; room int; added int; live boolean := false; partner uuid;
    v_hk real; v_slot text;
begin
    me := public.szf_guard();
    perform public.szf_siege_need(me);
    if p_side is null or p_side not in ('a', 'd') or p_sec is null or p_sec not between 2 and 5
       or p_kind is null or p_kind not in ('fleet', 'fleet_live', 'flight', 'stock', 'convoy') then
        raise exception 'szf:bad_arg';
    end if;
    if p_kind in ('fleet', 'fleet_live') and p_won is null then raise exception 'szf:bad_arg'; end if;
    if p_kind = 'fleet_live' and (p_room is null or p_room !~ '^[A-Za-z0-9_-]{6,64}$') then raise exception 'szf:bad_arg'; end if;
    if p_kind = 'flight' and (p_won is null or (p_won and (p_stars is null or p_stars not between 0 and 3))) then raise exception 'szf:bad_arg'; end if;
    if p_kind = 'stock' and (p_stars is null or p_stars not between 0 and 6) then raise exception 'szf:bad_arg'; end if;
    if p_kind = 'convoy' and (p_stars is null or p_stars not between 0 and 5) then raise exception 'szf:bad_arg'; end if;
    perform public.szf_siege_tick();
    v_phase := public.szf_siege_phase();
    if v_phase = 'peace' then raise exception 'szf:not_window'; end if;
    if v_phase = 'judged' then raise exception 'szf:closed'; end if;
    -- 늦은 쓰기 차단: 판정과 같은 잠금을 공유 모드로 쥔 뒤 '이 주가 판정됐는가'를 다시 본다(기다리는 사이 판정이 끝났을 수 있다)
    perform pg_advisory_xact_lock_shared(public.szf_siege_lockkey());
    wk := public.szf_week(); v_kday := public.szf_day();
    if exists (select 1 from public.szf_siege_state s where s.week = wk) then raise exception 'szf:closed'; end if;
    v_bloc := public.szf_bloc_of(me);
    if v_bloc is null then raise exception 'szf:not_pledged'; end if;
    if p_side = 'a' then
        select t.sec into v_target from public.szf_siege_target t where t.week = wk and t.bloc = v_bloc;
        if v_target is distinct from p_sec then raise exception 'szf:not_target'; end if;
    elsif (public.szf_siege_owners(wk))[p_sec - 1] is distinct from v_bloc then
        raise exception 'szf:not_target';
    end if;

    insert into public.szf_siege_me (uid, week, kday, bloc) values (me, wk, v_kday, v_bloc) on conflict do nothing;
    select * into r from public.szf_siege_me x where x.uid = me and x.week = wk and x.kday = v_kday for update;
    select coalesce(sum(x.pts), 0), coalesce(sum(x.stock_pts), 0), coalesce(sum(x.convoy), 0) into wk_play, wk_stock, wk_conv
      from public.szf_siege_me x where x.uid = me and x.week = wk;
    v_new := public.szf_siege_new_acct(me);
    v_day_cap := case when v_new then 12 else 24 end; v_wk_cap := case when v_new then 24 else 48 end;

    if p_kind = 'convoy' then
        if wk_conv > 0 then raise exception 'szf:cap'; end if;
        if p_stars = 0 then
            return jsonb_build_object('pts_added', 0, 'pts_today', r.pts, 'pts_week', wk_play + wk_conv, 'bloc', v_bloc, 'live', false, 'capped', false, 'reason', '');
        end if;
        update public.szf_siege_me set convoy = p_stars where uid = me and week = wk and kday = r.kday;
        insert into public.szf_siege_pts as p (week, sec, bloc, side, uid, kday, pts) values (wk, p_sec, v_bloc, p_side, me, v_kday, p_stars)
            on conflict (week, sec, bloc, side, uid, kday) do update set pts = p.pts + excluded.pts;
        return jsonb_build_object('pts_added', p_stars, 'pts_today', r.pts, 'pts_week', wk_play + wk_conv + p_stars, 'bloc', v_bloc, 'live', false, 'capped', false, 'reason', '');
    end if;

    if p_kind in ('fleet', 'fleet_live') then
        if r.fleet_n >= 2 then raise exception 'szf:cap'; end if;
        if p_kind = 'fleet_live' then
            if exists (select 1 from public.szf_siege_live l where l.week = wk and l.kday = v_kday and l.room_hash = p_room and l.uid = me) then
                raise exception 'szf:cap';                      -- 같은 방을 두 번 보고
            end if;
            -- 같은 방의 보고는 한 줄로 세운다(서로 다른 두 계정이 동시에 같은 짝을 잡는 경쟁을 막는다 — 같은 계정의 호출은 szf_guard 의 분당 행 잠금이 이미 줄 세운다)
            perform pg_advisory_xact_lock(hashtextextended('siege-room|' || wk || '|' || v_kday || '|' || p_room, 9));
            insert into public.szf_siege_live (week, kday, room_hash, uid, won) values (wk, v_kday, p_room, me, p_won);
            -- 짝: 같은 방 · 다른 계정 · 승패가 맞물림 · 아직 짝이 없음 · 오늘 같은 두 사람이 이미 짝이 된 적 없음
            select l.uid into partner from public.szf_siege_live l
             where l.week = wk and l.kday = v_kday and l.room_hash = p_room and l.uid <> me and l.won = not p_won and l.paired_with is null
               and not exists (select 1 from public.szf_siege_live q where q.week = wk and q.kday = v_kday
                                  and ((q.uid = me and q.paired_with = l.uid) or (q.uid = l.uid and q.paired_with = me)))
             order by l.uid limit 1;
            if partner is not null then
                -- 같은 두 사람이 서로 다른 두 방에서 동시에 짝이 되는 길을 막는다(방 잠금은 방마다라 모자란다): 두 사람(+날)의 짝 잠금을 쥔 뒤 '오늘 이미 짝'인지 다시 본다.
                -- 잠금 순서는 언제나 방 → 짝이라 교착이 없다. 이미 짝이 맺어졌으면 이 보고는 AI 판 점수.
                perform pg_advisory_xact_lock(hashtextextended('siege-pair|' || wk || '|' || v_kday || '|' || least(me::text, partner::text) || '|' || greatest(me::text, partner::text), 9));
                if exists (select 1 from public.szf_siege_live q where q.week = wk and q.kday = v_kday
                              and ((q.uid = me and q.paired_with = partner) or (q.uid = partner and q.paired_with = me))) then
                    partner := null;
                end if;
            end if;
            if partner is not null then
                -- 짝이 없는 쪽에만 건다(방 잠금 밖에서 누가 먼저 잡았더라도 덮어쓰지 않는다). 못 걸었으면 짝이 아니다 = AI 판 점수.
                update public.szf_siege_live set paired_with = me
                 where week = wk and kday = v_kday and room_hash = p_room and uid = partner and paired_with is null;
                if found then
                    live := true;
                    update public.szf_siege_live set paired_with = partner where week = wk and kday = v_kday and room_hash = p_room and uid = me;
                end if;
            end if;
        end if;
        raw := case when live then (case when p_won then 6 else 3 end) else (case when p_won then 5 else 2 end) end;
    elsif p_kind = 'flight' then
        if not p_won then
            return jsonb_build_object('pts_added', 0, 'pts_today', r.pts, 'pts_week', wk_play + wk_conv, 'bloc', v_bloc, 'live', false, 'capped', false, 'reason', 'fail');
        end if;
        if r.flight_n >= 4 then raise exception 'szf:cap'; end if;
        raw := case when r.flight_n = 0 then 3 + p_stars else 1 end;
    else  -- stock
        raw := least(p_stars, 4 - r.stock_pts, 6 - wk_stock);
        if raw <= 0 then raise exception 'szf:cap'; end if;
    end if;

    room := least(v_day_cap - r.pts, v_wk_cap - wk_play);
    added := greatest(0, least(raw, room));
    if added <= 0 then raise exception 'szf:cap'; end if;
    update public.szf_siege_me set pts = pts + added,
           fleet_n = fleet_n + (case when p_kind in ('fleet', 'fleet_live') then 1 else 0 end),
           flight_n = flight_n + (case when p_kind = 'flight' then 1 else 0 end),
           stock_pts = stock_pts + (case when p_kind = 'stock' then added else 0 end)
     where uid = me and week = wk and kday = r.kday;
    insert into public.szf_siege_pts as p (week, sec, bloc, side, uid, kday, pts) values (wk, p_sec, v_bloc, p_side, me, v_kday, added)
        on conflict (week, sec, bloc, side, uid, kday) do update set pts = p.pts + excluded.pts;
    select k.hk_rate into v_hk from public.szf_clock k where k.id = 1;
    if random() < coalesce(v_hk, 0.02) then perform public.szf_siege_housekeep(); end if;
    return jsonb_build_object('pts_added', added, 'pts_today', r.pts + added, 'pts_week', wk_play + wk_conv + added, 'bloc', v_bloc, 'live', live,
                              'capped', (added < raw or (p_kind = 'stock' and added < p_stars)), 'reason', case when (added < raw or (p_kind = 'stock' and added < p_stars)) then 'cap' else '' end);
end
$$;

-- 손님: 손님 몫(주·날짜·섹터·연합·편마다 한 칸, 6점까지)에 적는다. 한 사람으로 센다. 몫이 차면 pts_added 0. 로그인·분당 한도가 없으니 칸 한도가 전부다.
-- 로그인한 사람은 부를 수 없다(szf:forbidden — 내 점수는 szf_siege_add 로). 그렇지 않으면 계정 한도 위에 손님 몫이 얹히고, 정지된 계정도 계속 낼 수 있다(검토 1차 F1).
-- 정체가 없는 입구라 같은 손님이 여럿으로 불어나는 것은 막지 못한다 — 그래서 한 칸을 작게(하루 6점) 두었다. 계정 한 개의 한도(24)를 넘지 못하는 것은 그대로다.
-- p_bloc = 손님이 기기에서 고른 연합. 목표·성채 검사는 로그인 사용자와 같다. 돌려주는 값: {pts_added, pot, bloc}
--   pot 은 이 호출이 점수를 더했고 일요일 정오 전일 때만 나간다(0점 호출·가림 구간에는 null — 남의 연합의 손님 몫을 들여다보는 길을 막는다, 검토 1차 F4).
create or replace function public.szf_siege_guest(p_side text, p_sec int, p_kind text, p_won boolean default null, p_stars int default 0, p_bloc text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare wk int; v_kday int; v_phase text; v_target int; raw int := 0; pot int; added int; v_hidden boolean;
begin
    if auth.uid() is not null then raise exception 'szf:forbidden'; end if;
    if p_side is null or p_side not in ('a', 'd') or p_sec is null or p_sec not between 2 and 5
       or p_kind is null or p_kind not in ('fleet', 'fleet_live', 'flight', 'stock', 'convoy')
       or p_bloc is null or not (p_bloc = any(public.szf_siege_blocs())) then
        raise exception 'szf:bad_arg';
    end if;
    if p_kind in ('fleet', 'fleet_live', 'flight') and p_won is null then raise exception 'szf:bad_arg'; end if;
    if p_kind = 'flight' and p_won and (p_stars is null or p_stars not between 0 and 3) then raise exception 'szf:bad_arg'; end if;
    if p_kind = 'stock' and (p_stars is null or p_stars not between 0 and 6) then raise exception 'szf:bad_arg'; end if;
    if p_kind = 'convoy' and (p_stars is null or p_stars not between 0 and 5) then raise exception 'szf:bad_arg'; end if;
    perform public.szf_siege_tick();
    v_phase := public.szf_siege_phase();
    if v_phase = 'peace' then raise exception 'szf:not_window'; end if;
    if v_phase = 'judged' then raise exception 'szf:closed'; end if;
    perform pg_advisory_xact_lock_shared(public.szf_siege_lockkey());
    wk := public.szf_week(); v_kday := public.szf_day();
    if exists (select 1 from public.szf_siege_state s where s.week = wk) then raise exception 'szf:closed'; end if;
    if p_side = 'a' then
        select t.sec into v_target from public.szf_siege_target t where t.week = wk and t.bloc = p_bloc;
        if v_target is distinct from p_sec then raise exception 'szf:not_target'; end if;
    elsif (public.szf_siege_owners(wk))[p_sec - 1] is distinct from p_bloc then
        raise exception 'szf:not_target';
    end if;
    raw := case p_kind
        when 'fleet' then case when p_won then 5 else 2 end
        when 'fleet_live' then case when p_won then 5 else 2 end      -- 손님은 짝을 지을 수 없으니 AI 판 점수
        when 'flight' then case when p_won then 3 + p_stars else 0 end
        else p_stars end;
    if raw <= 0 then return jsonb_build_object('pts_added', 0, 'pot', null, 'bloc', p_bloc); end if;   -- 0점 호출은 칸을 읽지 않는다
    v_hidden := public.szf_siege_inweek() >= 561600;
    insert into public.szf_siege_guest (week, kday, sec, bloc, side) values (wk, v_kday, p_sec, p_bloc, p_side) on conflict do nothing;
    select g.pts into pot from public.szf_siege_guest g
     where g.week = wk and g.kday = v_kday and g.sec = p_sec and g.bloc = p_bloc and g.side = p_side for update;
    added := greatest(0, least(raw, 6 - pot));
    if added > 0 then
        update public.szf_siege_guest set pts = pts + added where week = wk and kday = v_kday and sec = p_sec and bloc = p_bloc and side = p_side;
    end if;
    return jsonb_build_object('pts_added', added, 'pot', case when v_hidden then null else pot + added end, 'bloc', p_bloc);
end
$$;

-- 선포: 지난 성채전에서 3점 이상 낸 사람이 한 표(평시에는 바꿀 수 있다). 가진 성채는 대상이 아니다.
-- 돌려주는 값: {ok, sec, target(방금 표가 반영된 임시 목표)}
-- 오류: szf:bad_arg · szf:closed(평시가 아니거나 시즌 첫 주 — 시즌 첫 주는 모두 자동 목표) · szf:not_pledged · szf:own_keep · szf:no_vote
create or replace function public.szf_siege_vote(p_sec int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid; wk int; v_bloc text; v_prev int;
begin
    me := public.szf_guard();
    perform public.szf_siege_need(me);
    if p_sec is null or p_sec not between 2 and 5 then raise exception 'szf:bad_arg'; end if;
    perform public.szf_siege_tick();
    wk := public.szf_week();
    if public.szf_siege_phase() <> 'peace' or public.szf_siege_is_reset(wk) then raise exception 'szf:closed'; end if;
    v_bloc := public.szf_bloc_of(me);
    if v_bloc is null then raise exception 'szf:not_pledged'; end if;
    if (public.szf_siege_owners(wk))[p_sec - 1] is not distinct from v_bloc then raise exception 'szf:own_keep'; end if;
    select coalesce(sum(x.pts), 0) + coalesce(sum(x.convoy), 0) into v_prev from public.szf_siege_me x where x.uid = me and x.week = wk - 1;
    if v_prev < 3 then raise exception 'szf:no_vote'; end if;
    insert into public.szf_siege_vote as v (week, uid, bloc, sec) values (wk, me, v_bloc, p_sec)
        on conflict (week, uid) do update set bloc = excluded.bloc, sec = excluded.sec;
    -- 방금 던진 표가 반영된 임시 목표를 바로 돌려준다(전황의 my.target 은 어깨너머 표라 최대 15초 늦다)
    return jsonb_build_object('ok', true, 'sec', p_sec, 'target', public.szf_siege_pick_for(wk, v_bloc));
end
$$;

-- 보강(가진 연합 사람, 평시): 우리 성채의 수비대에 p_units 점을 더한다. 합계는 round(0.4×G)까지.
-- 돌려주는 값: {fort, cap, added}. 오류: szf:bad_arg · szf:not_window · szf:not_pledged · szf:not_owner · szf:cap(이미 가득)
create or replace function public.szf_siege_fort(p_sec int, p_units int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid; wk int; v_bloc text; v_cap int; v_cur int; v_add int;
begin
    me := public.szf_guard();
    perform public.szf_siege_need(me);
    if p_sec is null or p_sec not between 2 and 5 or p_units is null or p_units not between 1 and 30 then raise exception 'szf:bad_arg'; end if;
    perform public.szf_siege_tick();
    if public.szf_siege_phase() <> 'peace' then raise exception 'szf:not_window'; end if;
    wk := public.szf_week();
    v_bloc := public.szf_bloc_of(me);
    if v_bloc is null then raise exception 'szf:not_pledged'; end if;
    if (public.szf_siege_owners(wk))[p_sec - 1] is distinct from v_bloc then raise exception 'szf:not_owner'; end if;
    v_cap := public.szf_siege_fortcap(public.szf_siege_g_for(wk));
    insert into public.szf_siege_fort (week, sec, bloc) values (wk, p_sec, v_bloc) on conflict do nothing;
    select f.fort into v_cur from public.szf_siege_fort f where f.week = wk and f.sec = p_sec and f.bloc = v_bloc for update;
    if v_cur >= v_cap then raise exception 'szf:cap'; end if;
    v_add := least(p_units, v_cap - v_cur);
    update public.szf_siege_fort set fort = fort + v_add where week = wk and sec = p_sec and bloc = v_bloc;
    return jsonb_build_object('fort', v_cur + v_add, 'cap', v_cap, 'added', v_add);
end
$$;

-- 방어진(성채지기만, 평시): 0 잡음 장막 · 1 먼 접근(기본) · 2 혼잡 항로. 이 주의 공격 비행에 걸린다. 오류: szf:bad_arg · szf:not_window · szf:not_keeper
create or replace function public.szf_siege_preset(p_sec int, p_preset int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid; kp public.szf_keep;
begin
    me := public.szf_guard();
    if p_sec is null or p_sec not between 2 and 5 or p_preset is null or p_preset not between 0 and 2 then raise exception 'szf:bad_arg'; end if;
    perform public.szf_siege_tick();
    if public.szf_siege_phase() <> 'peace' then raise exception 'szf:not_window'; end if;
    select * into kp from public.szf_keep k where k.sec = p_sec for update;
    -- 효력 있는 주인(시즌 첫 주는 모두 중립)의 성채지기이고, 지금도 그 연합 사람이어야 한다
    if kp.keeper_uid is distinct from me or kp.owner is null or kp.owner is distinct from public.szf_bloc_of(me)
       or (public.szf_siege_owners(public.szf_week()))[p_sec - 1] is distinct from kp.owner then
        raise exception 'szf:not_keeper';
    end if;
    update public.szf_keep set preset = p_preset where sec = p_sec;
    return jsonb_build_object('ok', true, 'sec', p_sec, 'preset', p_preset);
end
$$;

-- 참가 포드·시즌 포드 수령(그 주에 한 번). 포드는 숫자로 돌려주고 서버는 수령 기록만 남긴다.
--   참가: 그 주에 6점 이상(함대전·비행 3점 이상) → 1 · 이어받았거나 지켜 낸 성채에서 8점 이상 → +2 · 사람이 가장 적은 연합 사람 → +1
--   시즌: 시즌 마지막 주(주 % 4 = 3)를 수령할 때 같이 — 그 연합에서 3점 이상 낸 주가 2주 이상이면 2, 성채×주가 가장 많은 연합이면 +1
-- 돌려주는 값: {week, bloc, pods, muster:{base,bonus,support}, season:{pods,qualifying,top}}
-- 오류: szf:bad_arg · szf:not_closed(아직 판정 전) · szf:claimed · szf:no_part. 판정 뒤 4주가 지난 주는 szf:bad_arg.
create or replace function public.szf_siege_claim(p_week int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
    me uuid; v_m int; v_bloc text; v_total int; v_core int; v_base int := 0; v_bonus int := 0; v_support int := 0;
    v_season int; v_s0 int; v_q int := 0; v_sb text; v_spods int := 0; v_top boolean := false; v_pods int; st public.szf_siege_state;
    v_max int;
begin
    me := public.szf_guard();
    perform public.szf_siege_need(me);
    if p_week is null or p_week < 0 then raise exception 'szf:bad_arg'; end if;
    perform public.szf_siege_tick();
    select max(s.week) into v_m from public.szf_siege_state s;
    select * into st from public.szf_siege_state s where s.week = p_week;
    if st.week is null then
        if v_m is null or p_week > v_m or p_week >= public.szf_week() + 1 then raise exception 'szf:not_closed'; end if;
        raise exception 'szf:bad_arg';                        -- 판정 없이 건너뛴 주
    end if;
    if p_week < v_m - 3 then raise exception 'szf:bad_arg'; end if;
    if exists (select 1 from public.szf_siege_claims c where c.week = p_week and c.uid = me) then raise exception 'szf:claimed'; end if;

    -- 참가 포드: 그 주 내 점수가 가장 많은 연합
    select x.bloc, sum(x.pts) + sum(x.convoy), sum(x.pts - x.stock_pts) into v_bloc, v_total, v_core
      from public.szf_siege_me x where x.uid = me and x.week = p_week
     group by x.bloc order by sum(x.pts) + sum(x.convoy) desc, x.bloc limit 1;
    if v_bloc is not null and v_total >= 6 and v_core >= 3 then
        v_base := 1;
        if exists (select 1 from public.szf_siege_result r
                    where r.week = p_week and r.new_owner = v_bloc
                      and coalesce((select sum(x.pts) from public.szf_siege_pts x where x.week = p_week and x.sec = r.sec and x.bloc = v_bloc and x.uid = me
                                       and x.side = case when r.flipped then 'a' else 'd' end), 0) >= 8
                      and (r.flipped or r.old_owner = v_bloc)) then
            v_bonus := 2;
        end if;
        if st.support is not distinct from v_bloc then v_support := 1; end if;
    end if;

    -- 시즌 포드(시즌 마지막 주를 수령할 때)
    if ((p_week % 4) + 4) % 4 = 3 then
        v_season := public.szf_kseason(p_week); v_s0 := v_season * 4;
        select y.bloc into v_sb from (
            select w.bloc, count(*) filter (where w.tot >= 3) as q,
                   coalesce((select count(*) from public.szf_siege_result r where r.week between v_s0 and v_s0 + 3 and r.new_owner = w.bloc), 0) as kw
              from (select x.bloc, x.week, sum(x.pts) + sum(x.convoy) as tot from public.szf_siege_me x
                     where x.uid = me and x.week between v_s0 and v_s0 + 3 group by x.bloc, x.week) w
             group by w.bloc) y
         order by y.q desc, y.kw desc, y.bloc limit 1;
        if v_sb is not null then
            select count(*)::int into v_q from (select x.week from public.szf_siege_me x
                 where x.uid = me and x.bloc = v_sb and x.week between v_s0 and v_s0 + 3 group by x.week having sum(x.pts) + sum(x.convoy) >= 3) q;
            if v_q >= 2 then
                v_spods := 2;
                select max(c) into v_max from (select count(*) as c from public.szf_siege_result r
                                                where r.week between v_s0 and v_s0 + 3 and r.new_owner is not null group by r.new_owner) z;
                if v_max > 0 and (select count(*) from public.szf_siege_result r where r.week between v_s0 and v_s0 + 3 and r.new_owner = v_sb) = v_max then
                    v_top := true; v_spods := v_spods + 1;
                end if;
            end if;
        end if;
    end if;

    v_pods := v_base + v_bonus + v_support + v_spods;
    if v_pods <= 0 then raise exception 'szf:no_part'; end if;
    insert into public.szf_siege_claims (week, uid, pods) values (p_week, me, v_pods) on conflict do nothing;
    if not found then raise exception 'szf:claimed'; end if;
    return jsonb_build_object('week', p_week, 'bloc', coalesce(v_bloc, v_sb), 'pods', v_pods,
        'muster', jsonb_build_object('base', v_base, 'bonus', v_bonus, 'support', v_support),
        'season', jsonb_build_object('pods', v_spods, 'qualifying', v_q, 'top', v_top));
end
$$;

-- 성채 몫(하루 포드 1개): 성채를 쥔 연합 사람이면 몇 곳을 쥐었든 하루 한 번. 오류: szf:none(내 연합이 쥔 성채가 없다) · szf:claimed(오늘 받았다)
create or replace function public.szf_keep_share() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid; v_bloc text; d int; v_last int;
begin
    me := public.szf_guard();
    perform public.szf_siege_need(me);
    perform public.szf_siege_tick();
    v_bloc := public.szf_bloc_of(me);
    -- 읽을 수 있는 주인으로 본다: 판정에서 막 바뀐 성채는 이 사람에게 빛이 닿기 전까지 옛 주인의 것이다(몫이 소식보다 먼저 열리지 않는다)
    if v_bloc is null or not coalesce(v_bloc = any(public.szf_siege_owners_for(me, public.szf_week())), false) then raise exception 'szf:none'; end if;
    d := public.szf_day();
    insert into public.szf_siege_share (uid, kday) values (me, -1) on conflict do nothing;
    select s.kday into v_last from public.szf_siege_share s where s.uid = me for update;
    if v_last >= d then raise exception 'szf:claimed'; end if;
    update public.szf_siege_share set kday = d where uid = me;
    return jsonb_build_object('pods', 1);
end
$$;

-- 전황. 손님(anon)도 같은 세계를 본다. 반환의 점수는 전부 천분율(÷1000 = 화면 점수).
-- {v, now_ms, week, season, phase('peace'|'siege'|'judged'), hidden, ends_at(ms), g, support, vote_open, held, kw, targets, my, keeps, last}
--   keeps[] = {sec, owner, keeper:{nickname}|null, weeks, preset, fort, garrison, atk:{연합:점수|null}, def:점수|null, fresh, lead, pending}
--     atk 의 키 = 이번 주 이 성채를 목표로 얼린 연합(성채전 중에만). 숫자가 null 이면 가려졌다(남의 연합: 일요일 정오부터 판정까지).
--     fresh=false 이면 남의 숫자는 '어제 소식'(빛의 지연: 내 섹터와 그 섹터의 지연이 오늘 흐른 시간보다 길다). 내 연합 숫자는 언제나 지금.
--     lead = 내 연합이 이 성채에서 앞서는가(공격이면 내 공격 > 수비, 수비면 수비 > 가장 높은 공격). 내가 걸린 성채에서만 · 성채전 중에만.
--     pending = 판정에서 주인이 바뀐 성채인데 아직 빛이 안 온 사람(그 주 점수를 안 낸 사람 · 최대 10분)이면 true 이고 옛 주인을 보여 준다.
--   my = {bloc, next, eff_week, target, target_frozen, pts_today, pts_week, convoy, keeper_of[], voted, can_vote, share_ready, claimable[]}
--   last = {week, judged_at_ms, results:[{sec, prev, owner, flipped, atk_bloc, atk_milli, def_milli, garrison_milli, g, keeper:{nickname}|null}]}
-- 계정 id 는 나가지 않는다(성채지기도 닉네임만 — 내가 성채지기인지는 my.keeper_of). 정지·'오프라인 표시' 성채지기는 keeper null. 프로필은 닉네임·상태 칸만 안에서 읽는다.
create or replace function public.szf_siege_view() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
    me uuid := auth.uid(); v_blocs text[] := public.szf_siege_blocs(); v_now timestamptz; wk int; v_kday int; inw numeric; phase text; hidden boolean;
    v_bloc text; v_vsec int := 1; v_owners text[]; v_g int; v_held int[]; v_leader int := 0; v_elapsed numeric; v_next numeric;
    v_m int; mst public.szf_siege_state; v_part boolean := false; v_kban uuid[]; v_snap jsonb;
    keeps jsonb := '[]'::jsonb; s int; bi int; b text; o text; oi int; kp public.szf_keep; res public.szf_siege_result;
    v_fort int; gar bigint; fresh boolean; atk jsonb; def bigint; lead boolean; av bigint; tv bigint; mine boolean; pend boolean;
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
    if phase <> 'peace' then
        select coalesce(jsonb_object_agg(t.bloc, t.sec), '{}'::jsonb) into v_targets from public.szf_siege_target t where t.week = wk;
    end if;
    -- 참가자 수에 비례하는 무거운 숫자는 어깨너머 표에서(15초에 한 번만 새로 만든다). 가림·빛의 지연·내 연합 숫자는 아래에서 사람마다 씌운다.
    v_snap := public.szf_siege_snap_get(wk, v_kday, phase, v_targets, v_owners);
    -- 이름을 가릴 성채지기: 지금 성채지기 + 마지막 판정 결과의 성채지기 중 정지·오프라인 표시인 사람
    v_kuids := array(select k.keeper_uid from public.szf_keep k where k.keeper_uid is not null
                     union select r.keeper_uid from public.szf_siege_result r where r.week = v_m and r.keeper_uid is not null);
    v_kban := public.szf_siege_quiet_of(v_kuids);
    v_vo := public.szf_siege_owners_for(me, wk);          -- 이 사람이 읽을 수 있는 주인(빛이 안 온 성채는 옛 주인)

    for s in 2 .. 5 loop
        o := v_owners[s - 1]; oi := case when o is null then null else array_position(v_blocs, o) end;
        select * into kp from public.szf_keep k where k.sec = s;
        select * into res from public.szf_siege_result r where r.week = v_m and r.sec = s;
        pend := public.szf_siege_pend(me, s);
        v_pends := v_pends || pend;
        v_fort := case when o is null then 0 else coalesce((select f.fort from public.szf_siege_fort f where f.week = wk and f.sec = s and f.bloc = o), 0) end;
        gar := public.szf_siege_garrison(v_g, o is not null, case when oi is null then 0 else v_held[oi] end, v_fort);
        fresh := public.szf_lag_seconds(v_vsec, s) <= v_elapsed;        -- 신선하지 않으면 남의 숫자는 표의 '어제까지' 값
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
                if b is distinct from o and (v_targets ->> b) = s::text then
                    mine := (b = v_bloc);
                    av := null; tv := null;
                    if mine then
                        -- 우리 연합의 숫자는 언제나 지금
                        tv := public.szf_siege_side(v_g, wk, s, b, 'a', public.szf_siege_snap_p(v_snap, 'a:' || s || ':' || b, false), v_leader, v_held[bi]);
                        atrue := tv; av := tv;
                    elsif not hidden or o = v_bloc then
                        -- 남의 숫자: 이 섹터에서 빛이 닿은 만큼만(먼 성채는 어제까지 — maxd). 앞섬·뒤짐(lead)도 같은 데이터로 센다(검토 1차 F5)
                        tv := public.szf_siege_side(v_g, wk, s, b, 'a', public.szf_siege_snap_p(v_snap, 'a:' || s || ':' || b, not fresh), v_leader, v_held[bi]);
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
                    dtrue := gar + public.szf_siege_side(v_g, wk, s, o, 'd', public.szf_siege_snap_p(v_snap, 'd:' || s, false), v_leader, v_held[oi]);
                    dview := dtrue; def := dtrue;
                elsif not hidden or atrue is not null then
                    dview := gar + public.szf_siege_side(v_g, wk, s, o, 'd', public.szf_siege_snap_p(v_snap, 'd:' || s, not fresh), v_leader, v_held[oi]);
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
            if v_tgt is null and phase = 'peace' then v_tgt := (v_snap -> 'pick' ->> v_bloc)::int; end if;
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
    v_sup := v_snap ->> 'support';
    return jsonb_build_object('v', 1, 'now_ms', floor(extract(epoch from v_now) * 1000)::bigint, 'week', wk, 'season', public.szf_kseason(wk),
        'phase', phase, 'hidden', hidden, 'ends_at', floor((extract(epoch from v_now)::numeric + (v_next - inw)) * 1000)::bigint,
        'g', v_g, 'support', v_sup, 'vote_open', (phase = 'peace' and not public.szf_siege_is_reset(wk)),
        'held', v_heldj, 'kw', v_kwj, 'targets', v_targets, 'my', v_my, 'keeps', keeps, 'last', v_last);
end
$$;

-- ---------------------------------------------------------------------
-- 7. 권한 — 이 파일의 함수만 기본 권한을 걷고 아래 목록만 연다(빛길 함수는 건드리지 않는다)
-- ---------------------------------------------------------------------
do $grants$
declare f record;
begin
    for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
              where p.pronamespace = 'public'::regnamespace and (p.proname like 'szf\_siege\_%' or p.proname = 'szf_keep_share') loop
        execute format('revoke all on function %s from public, anon, authenticated', f.sig);
        if f.proname = 'szf_siege_view' then
            execute format('grant execute on function %s to anon, authenticated', f.sig);
        elsif f.proname = 'szf_siege_guest' then
            execute format('grant execute on function %s to anon', f.sig);
        elsif f.proname in ('szf_siege_vote', 'szf_siege_fort', 'szf_siege_add', 'szf_siege_preset', 'szf_siege_claim', 'szf_keep_share') then
            execute format('grant execute on function %s to authenticated', f.sig);
        end if;
    end loop;
end
$grants$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- 8. 자가 시험 — 가짜 사용자 일곱으로 한 주를 통째로 돌린다(선포·점수·한도·실시간 짝·손님 몫·판정·늦은 쓰기·보강·방어진·수령·성채 몫·시즌 포드).
--    빛길 SQL 의 시계(szf_clock)로 시간을 옮기고, 시험 행(사용자·표·시계)은 하위 트랜잭션을 되돌려 전부 사라진다
--    (성채전 표를 비우는 delete 도 같이 되돌아간다). 하나라도 틀리면 예외 → 파일 전체가 취소된다.
-- ---------------------------------------------------------------------
create or replace function pg_temp.szf_s_ok(p_cond boolean, p_msg text) returns int language plpgsql as $$
begin
    if p_cond is not true then raise exception 'szf-siege 자가 시험 실패: %', p_msg; end if;
    return 1;
end $$;
create or replace function pg_temp.szf_s_err(p_sql text, p_err text) returns int language plpgsql as $$
declare m text;
begin
    begin execute p_sql; exception when others then m := sqlerrm; end;
    if m is distinct from p_err then
        raise exception 'szf-siege 자가 시험 실패: [%] 기대 % / 실제 %', p_sql, p_err, coalesce(m, '(오류 없음)');
    end if;
    return 1;
end $$;
create or replace function pg_temp.szf_s_try(p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
    begin execute p_sql into r; exception when others then raise exception 'szf-siege 자가 시험 실패: [%] 예상 밖 오류 %', p_sql, sqlerrm; end;
    return r;
end $$;
create or replace function pg_temp.szf_s_as(p_uid uuid) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
    perform set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
end $$;
create or replace function pg_temp.szf_s_ts(p_week int, p_dow int, p_h int, p_m int, p_s int) returns timestamptz language sql as $$
    select to_timestamp(((20458 + 7 * p_week)::numeric * 86400) + p_dow * 86400 + p_h * 3600 + p_m * 60 + p_s - 32400)
$$;
create or replace function pg_temp.szf_s_clock(p_week int, p_dow int, p_h int, p_m int, p_s int) returns void language plpgsql as $$
begin
    update public.szf_clock set t = pg_temp.szf_s_ts(p_week, p_dow, p_h, p_m, p_s), hk_rate = 0 where id = 1;
end $$;

do $selftest$
declare
    n int := 0; v_full boolean := false; v_err text := ''; v_bad text; v_ban_col boolean; v_ms_col boolean;
    ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ud uuid := gen_random_uuid();
    ue uuid := gen_random_uuid(); uf uuid := gen_random_uuid(); ug uuid := gen_random_uuid();
    xs uuid[] := array(select gen_random_uuid() from generate_series(1, 20));     -- 이름 없는 가짜 계정 20(표 재료) — 20번째는 정지 계정
    w0 int := 4000; v_t int; r jsonb; v jsonb; i int; k0 int; v_j1 timestamptz; v_atk bigint; v_def bigint;
    v_inv0 bigint; v_gen0 bigint; v_x bigint; v_tc int; v_tl int; v_kd int; v_m int;
begin
    begin
        -- 사용자가 필요 없는 것: 순수 함수(기기 SZFS 의 골든 값) · 단계 경계 · 권한
        n := n + pg_temp.szf_s_ok(public.szf_siege_fnv('a') = 3826002220 and public.szf_siege_fnv('') = 2166136261, 'fnv1a32 표준값');
        n := n + pg_temp.szf_s_ok(public.szf_siege_fnv('siege|0|2|league|a') = 3222794956 and public.szf_siege_drone(12, 0, 2, 'league', 'a') = 9000
                and public.szf_siege_drone(30, 0, 2, 'league', 'a') = 22500, '무인 함대 골든 값');
        n := n + pg_temp.szf_s_ok(public.szf_siege_score(array[]::int[]) = 0 and public.szf_siege_score(array[10]) = 10000
                and public.szf_siege_score(array_fill(12, array[60])) = 76452, '여덟 기둥·꼬리 점수');
        n := n + pg_temp.szf_s_ok(public.szf_siege_catchup(0, 0) = 0 and public.szf_siege_catchup(2, 1) = 120 and public.szf_siege_catchup(4, 0) = 360
                and public.szf_siege_catchup(9, 0) = 360 and public.szf_siege_catchup(1, 3) = 0, '따라잡기');
        n := n + pg_temp.szf_s_ok(public.szf_siege_g(null) = 12 and public.szf_siege_g(3) = 12 and public.szf_siege_g(9) = 18 and public.szf_siege_g(40) = 30
                and public.szf_siege_garrison(12, false, 0, 0) = 19200 and public.szf_siege_garrison(12, true, 1, 0) = 13000
                and public.szf_siege_garrison(12, true, 4, 0) = 7000 and public.szf_siege_fortcap(12) = 5 and public.szf_siege_fortcap(30) = 12
                and public.szf_siege_garrison(12, true, 1, 2) = 15000 and public.szf_siege_garrison(12, true, 1, 99) = 18000, 'G · 수비대 · 보강 한도(한도 밖 보강은 잘린다)');
        n := n + pg_temp.szf_s_ok(public.szf_siege_phase_of(0) = 'peace' and public.szf_siege_phase_of(431999.999) = 'peace' and public.szf_siege_phase_of(432000) = 'siege'
                and public.szf_siege_phase_of(597599.999) = 'siege' and public.szf_siege_phase_of(597600) = 'judged' and public.szf_siege_phase_of(604799.999) = 'judged'
                and public.szf_siege_judge_ts(4000) = pg_temp.szf_s_ts(4000, 6, 22, 0, 0), '단계 경계');
        n := n + pg_temp.szf_s_ok(not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
                    and (c.relname = 'szf_keep' or c.relname like 'szf\_siege\_%')
                    and (has_table_privilege('anon', c.oid, 'select, insert, update, delete') or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete') or not c.relrowsecurity))
                and (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (c.relname = 'szf_keep' or c.relname like 'szf\_siege\_%')) = 13
                and not exists (select 1 from pg_policies where schemaname = 'public' and (tablename = 'szf_keep' or tablename like 'szf\_siege\_%')), '표 13개 RLS · 직접 권한 없음');
        select string_agg(p.proname, ',' order by p.proname) into v_bad from pg_proc p
         where p.pronamespace = 'public'::regnamespace and (p.proname like 'szf\_siege\_%' or p.proname = 'szf_keep_share') and has_function_privilege('anon', p.oid, 'execute');
        n := n + pg_temp.szf_s_ok(v_bad = 'szf_siege_guest,szf_siege_view', '손님에게 열린 성채전 함수는 정확히 둘: ' || coalesce(v_bad, ''));
        select string_agg(p.proname, ',' order by p.proname) into v_bad from pg_proc p
         where p.pronamespace = 'public'::regnamespace and (p.proname like 'szf\_siege\_%' or p.proname = 'szf_keep_share') and has_function_privilege('authenticated', p.oid, 'execute');
        n := n + pg_temp.szf_s_ok(v_bad = 'szf_keep_share,szf_siege_add,szf_siege_claim,szf_siege_fort,szf_siege_preset,szf_siege_view,szf_siege_vote',
                '로그인 사용자에게 열린 성채전 함수 집합(손님 함수는 손님 전용): ' || coalesce(v_bad, ''));

        -- 시험은 먼 주(4000 = 시즌 첫 주)에서 하고, 성채전 표를 비운 채(하위 트랜잭션이 되돌린다) 시작한다.
        -- 살아 있는 호출과 겹치지 않게: 판정 잠금 → 어깨너머 표 잠금 순서(판정이 쓰는 순서와 같다)로 먼저 쥔다. 어깨너머 표는 한 줄이라 살아 있는 호출이 시험 도중 커밋하면 시험이 거짓으로 틀린다.
        perform pg_advisory_xact_lock(public.szf_siege_lockkey());
        perform pg_advisory_xact_lock(public.szf_siege_snap_lockkey());
        delete from public.szf_siege_claims; delete from public.szf_siege_share; delete from public.szf_siege_result; delete from public.szf_siege_state;
        delete from public.szf_siege_fort; delete from public.szf_siege_vote; delete from public.szf_siege_live; delete from public.szf_siege_guest;
        delete from public.szf_siege_pts; delete from public.szf_siege_me; delete from public.szf_siege_target;
        update public.szf_keep set owner = null, keeper_uid = null, preset = 1, since_week = null;
        update public.szf_siege_snap set ttl_ms = 0, valid = false, inv = 0, gen = 0;      -- 아래 본 흐름은 호출마다 새로 센다(ttl 시험은 맨 끝 한 구간에서)
        perform pg_temp.szf_s_clock(w0, 0, 10, 0, 0);
        v_ban_col := exists (select 1 from pg_attribute where attrelid = to_regclass('public.profiles') and attname = 'banned_at' and not attisdropped);
        v_ms_col := exists (select 1 from pg_attribute where attrelid = to_regclass('public.profiles') and attname = 'manual_status' and not attisdropped);

        begin
            insert into auth.users (id) values (ua), (ub), (uc), (ud), (ue), (uf), (ug);
            insert into auth.users (id) select unnest(xs);
            insert into public.profiles (id, nickname) values (ua, 'SgA' || substr(md5(ua::text), 1, 8)), (ub, 'SgB' || substr(md5(ub::text), 1, 8)),
                (uc, 'SgC' || substr(md5(uc::text), 1, 8)), (ud, 'SgD' || substr(md5(ud::text), 1, 8)), (ue, 'SgE' || substr(md5(ue::text), 1, 8)),
                (uf, 'SgF' || substr(md5(uf::text), 1, 8)), (ug, 'SgG' || substr(md5(ug::text), 1, 8)), (xs[20], 'SgX' || substr(md5(xs[20]::text), 1, 8));
            update public.profiles set profile_complete = (id <> uf) where id in (ua, ub, uc, ud, ue, uf, ug);
            update public.profiles set created_at = public.szf_now() - interval '1 day' where id = ue;
            update public.profiles set created_at = public.szf_now() - interval '90 days' where id in (ua, ub, uc, ud, uf, ug);
            if v_ban_col then execute 'update public.profiles set banned_at = now() where id = $1' using xs[20]; end if;
            insert into public.szf_pilots (uid, bloc, sec) values (ua, 'commons', 5), (ub, 'commons', 2), (uc, 'league', 3), (ud, 'assembly', 4), (ue, 'choir', 1), (uf, 'commons', 1), (ug, 'league', 1)
                on conflict (uid) do update set bloc = excluded.bloc, sec = excluded.sec;
            v_full := true;
        exception when others then
            v_full := false; v_err := sqlerrm;
        end;
        if not v_full and coalesce(current_setting('szf.allow_partial', true), '') <> 'on' then
            raise exception 'szf-siege 자가 시험 실패: 가짜 계정을 만들 수 없어 실제 흐름을 시험하지 못했다 (%). 이 문구를 알려 주세요. 부분 시험만 허용하려면 먼저 select set_config(''szf.allow_partial'', ''on'', false); 를 Run 한 뒤 이 파일을 다시 Run.', left(v_err, 200);
        end if;

        if v_full then
            -- 월요일(시즌 첫 주): 첫 호출이 지난 시즌을 채운다 · 모두 중립 · 손님도 같은 세계 · 계정 id 가 새지 않는다
            perform pg_temp.szf_s_as(null);
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok(v ->> 'phase' = 'peace' and (v ->> 'week')::int = w0 and (v ->> 'g')::int = 12 and jsonb_array_length(v -> 'keeps') = 4
                    and (select count(*) from public.szf_siege_state) = 4 and (v -> 'my' ->> 'bloc') is null, '첫 호출: 지난 시즌 4주를 채운다');
            n := n + pg_temp.szf_s_ok(not exists (select 1 from jsonb_array_elements(v -> 'keeps') e where e ->> 'owner' is not null or e -> 'keeper' <> 'null'::jsonb)
                    and v::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', '시즌 첫 주는 모두 중립 · 계정 id 없음');
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', 2, ''fleet'', true)', 'szf:login');
            n := n + pg_temp.szf_s_err('select public.szf_siege_vote(2)', 'szf:login');
            n := n + pg_temp.szf_s_err('select public.szf_keep_share()', 'szf:login');
            perform pg_temp.szf_s_as(uf);
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', 2, ''fleet'', true)', 'szf:no_profile');
            perform pg_temp.szf_s_as(ua);
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', 2, ''fleet'', true)', 'szf:not_window');
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''x'', 2, ''fleet'', true)', 'szf:bad_arg');
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', 9, ''fleet'', true)', 'szf:bad_arg');
            n := n + pg_temp.szf_s_err('select public.szf_siege_vote(2)', 'szf:closed');
            n := n + pg_temp.szf_s_err('select public.szf_siege_fort(2, 1)', 'szf:not_owner');
            n := n + pg_temp.szf_s_err('select public.szf_siege_preset(2, 1)', 'szf:not_keeper');
            n := n + pg_temp.szf_s_err('select public.szf_keep_share()', 'szf:none');
            n := n + pg_temp.szf_s_err('select public.szf_siege_claim(' || w0 || ')', 'szf:not_closed');
            -- 토요일: 목표가 얼고(시즌 첫 주 = 자동 목표: (연합 번호 + 주) mod 4 번째 성채) 점수를 적는다
            perform pg_temp.szf_s_clock(w0, 5, 1, 0, 0);
            perform pg_temp.szf_s_as(null);
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok(v ->> 'phase' = 'siege' and (select count(*) from public.szf_siege_target where week = w0) = 4
                    and (select count(*) from jsonb_object_keys(v -> 'targets')) = 4, '토요일 이후 목표가 얼었다');
            n := n + pg_temp.szf_s_ok((select sec from public.szf_siege_target where week = w0 and bloc = 'commons') = 2
                    and (select sec from public.szf_siege_target where week = w0 and bloc = 'league') = 3
                    and (select sec from public.szf_siege_target where week = w0 and bloc = 'assembly') = 4
                    and (select sec from public.szf_siege_target where week = w0 and bloc = 'choir') = 5, '자동 목표 표(시즌 첫 주)');
            perform pg_temp.szf_s_as(ua);
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''d'', 2, ''fleet'', true)', 'szf:not_target');
            r := public.szf_siege_add('a', (select sec from public.szf_siege_target where week = w0 and bloc = 'commons'), 'fleet', true);
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 5 and r ->> 'bloc' = 'commons', '함대전 승 5점 · 연합은 서버가 정한다');
            select sec into v_t from public.szf_siege_target where week = w0 and bloc = 'commons';
            r := public.szf_siege_add('a', v_t, 'fleet', false);
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 2, '함대전 패 2점');
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', ' || v_t || ', ''fleet'', true)', 'szf:cap');
            r := public.szf_siege_add('a', v_t, 'flight', true, 3);
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 6, '첫 비행 3 + 별 3');
            for i in 1 .. 3 loop
                r := public.szf_siege_add('a', v_t, 'flight', true, 3);
                n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 1, '다시 성공한 비행은 1점(별과 무관)');
            end loop;
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', ' || v_t || ', ''flight'', true, 3)', 'szf:cap');      -- 하루 비행 4번
            r := public.szf_siege_add('a', v_t, 'stock', null, 6);
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 4 and (r ->> 'capped')::boolean and (r ->> 'pts_today')::int = 20, '비축은 하루 4점');
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', ' || v_t || ', ''stock'', null, 1)', 'szf:cap');
            r := public.szf_siege_add('a', v_t, 'convoy', null, 3);
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 3 and (r ->> 'pts_week')::int = 23, '비축선 3점');
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', ' || v_t || ', ''convoy'', null, 1)', 'szf:cap');
            -- 로그인한 사람은 손님 몫을 부를 수 없다(계정 한도 위에 손님 몫이 얹히지 않게)
            n := n + pg_temp.szf_s_err('select public.szf_siege_guest(''a'', ' || v_t || ', ''fleet'', true, 0, ''commons'')', 'szf:forbidden');
            -- 가입 7일 안(ue, 합창단 목표 5): 하루 12점
            perform pg_temp.szf_s_as(ue);
            r := public.szf_siege_add('a', 5, 'fleet', true); r := public.szf_siege_add('a', 5, 'fleet', true);
            r := public.szf_siege_add('a', 5, 'flight', true, 3);
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 2 and (r ->> 'pts_today')::int = 12 and (r ->> 'capped')::boolean, '가입 7일 안은 하루 12점');
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', 5, ''stock'', null, 1)', 'szf:cap');
            -- 비축 하루 4점(uc, 리그 목표 3) · 실시간: 한쪽만 보고하면 AI 판 점수, 짝이 맞으면 양쪽 실시간 점수(ud 승 → ug 패)
            perform pg_temp.szf_s_as(uc);
            r := public.szf_siege_add('a', 3, 'stock', null, 6);
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 4 and (r ->> 'capped')::boolean, '비축: 하루 4점에서 잘린다');
            perform pg_temp.szf_s_as(ud);
            r := public.szf_siege_add('a', 4, 'fleet_live', true, 0, 'roomSELF1');
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 5 and not (r ->> 'live')::boolean, '실시간: 한쪽만 보고하면 AI 판 점수');
            perform pg_temp.szf_s_as(ug);
            r := public.szf_siege_add('a', 3, 'fleet', true);
            r := public.szf_siege_add('a', 3, 'fleet_live', false, 0, 'roomSELF1');
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 3 and (r ->> 'live')::boolean, '실시간: 짝이 맞으면 패 3점');
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', 3, ''fleet_live'', false, 0, ''roomSELF1'')', 'szf:cap');
            -- 손님 몫은 6점에서 멈춘다 · 짝을 지을 수 없다 · 0점 호출은 아무것도 내보내지 않는다
            perform pg_temp.szf_s_as(null);
            for i in 1 .. 3 loop r := public.szf_siege_guest('a', v_t, 'flight', true, 3, 'commons'); end loop;
            n := n + pg_temp.szf_s_ok((r ->> 'pot')::int = 6 and (r ->> 'pts_added')::int = 0, '손님 몫 6점');
            r := public.szf_siege_guest('a', 3, 'fleet_live', true, 0, 'league');
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 5 and (r ->> 'pot')::int = 5, '손님 실시간은 AI 판 점수 5');
            r := public.szf_siege_guest('a', 3, 'fleet', true, 0, 'league');
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 1 and (r ->> 'pot')::int = 6, '손님 몫은 남은 만큼만');
            r := public.szf_siege_guest('a', 3, 'stock', null, 0, 'league');
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 0 and r -> 'pot' = 'null'::jsonb, '0점 호출은 손님 몫을 알려 주지 않는다');
            n := n + pg_temp.szf_s_err('select public.szf_siege_guest(''a'', 3, ''fleet'', true, 0, ''nope'')', 'szf:bad_arg');
            -- 일요일 정오: 남의 숫자는 가려진다 · 가림 구간의 손님 호출은 몫을 알려 주지 않는다
            perform pg_temp.szf_s_clock(w0, 6, 12, 0, 0);
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((v ->> 'hidden')::boolean and not exists (select 1 from jsonb_array_elements(v -> 'keeps') e, jsonb_each(e -> 'atk') a where a.value <> 'null'::jsonb), '일요일 정오 이후 손님에게 숫자가 없다');
            r := public.szf_siege_guest('a', 5, 'fleet', true, 0, 'choir');          -- 새 날(일요일)의 칸: 점수는 들어가되 몫은 알려 주지 않는다
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 5 and r -> 'pot' = 'null'::jsonb, '가림 구간: 손님 몫 비공개');
            perform pg_temp.szf_s_as(uc);
            r := public.szf_siege_add('a', 3, 'stock', null, 6);        -- 주말 비축 6점 중 남은 2점(토 4 + 일 2)
            n := n + pg_temp.szf_s_ok((r ->> 'pts_added')::int = 2, '비축 주말 6점');
            -- 3점 이상 낸 가짜 계정 여섯을 더해 다음 주 G 를 올린다(W = 계정 다섯 + 여섯 = 11 → G 22)
            for i in 1 .. 6 loop
                insert into public.szf_siege_me (uid, week, kday, bloc, pts) values (xs[i], w0, 20458 + 7 * w0 + 5, 'choir', 3);
            end loop;
            -- 22:00:00 판정, 늦은 쓰기는 닫혀 있다
            perform pg_temp.szf_s_clock(w0, 6, 22, 0, 0);
            perform pg_temp.szf_s_as(null);
            n := n + pg_temp.szf_s_err('select public.szf_siege_guest(''a'', ' || v_t || ', ''fleet'', true, 0, ''commons'')', 'szf:closed');
            perform pg_temp.szf_s_as(ua);
            n := n + pg_temp.szf_s_err('select public.szf_siege_add(''a'', ' || v_t || ', ''fleet'', true)', 'szf:closed');
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok(v ->> 'phase' = 'judged' and (select count(*) from public.szf_siege_result where week = w0) = 4 and (select count(*) from public.szf_siege_state where week = w0) = 1, '22:00:00 에 판정');
            n := n + pg_temp.szf_s_ok((select judged_at from public.szf_siege_state where week = w0) = public.szf_siege_judge_ts(w0), '판정 시각 = 예정된 시각');
            select atk_milli, def_milli into v_atk, v_def from public.szf_siege_result where week = w0 and sec = v_t;
            n := n + pg_temp.szf_s_ok((select flipped from public.szf_siege_result where week = w0 and sec = v_t) = (v_atk > v_def)
                    and v_atk >= public.szf_siege_drone(12, w0, v_t, 'commons', 'a'), '판정: 이어받음 = 공격 > 수비');
            -- 판정 값 그대로: 성채 2 = 무인 함대 18156 + 여덟 기둥(내 23 · 손님 6 → 23000 + 6×0.707) · 수비는 중립 수비대 19200 · 성채지기 = 가장 많이 낸 나
            n := n + pg_temp.szf_s_ok((select atk_milli = 45398 and def_milli = 19200 and garrison_milli = 19200 and flipped and new_owner = 'commons' and keeper_uid = ua and g = 12
                    from public.szf_siege_result where week = w0 and sec = 2), '판정 정확값: 성채 2 (공격 45398 · 수비 19200 · 이어받음 · 성채지기 = 나)');
            n := n + pg_temp.szf_s_ok((select atk_milli = 17192 and def_milli = 19200 and not flipped and new_owner is null and atk_bloc = 'league'
                    from public.szf_siege_result where week = w0 and sec = 3), '판정 정확값: 성채 3 (공격 17192 < 수비 19200 · 그대로 중립)');
            n := n + pg_temp.szf_s_ok((select atk_milli = public.szf_siege_drone(12, w0, 4, 'assembly', 'a') + public.szf_siege_score(array[5]) and not flipped from public.szf_siege_result where week = w0 and sec = 4)
                    and (select atk_milli = public.szf_siege_drone(12, w0, 5, 'choir', 'a') + public.szf_siege_score(array[12, 5]) and flipped and keeper_uid = ue from public.szf_siege_result where week = w0 and sec = 5),
                    '판정: 성채 4·5 는 score() 와 같은 값');
            -- 다음 주 G: 이 주 W(3점 이상 낸 계정) 11 → G 22, 그 주 보강 한도 round(0.4×22) = 9
            n := n + pg_temp.szf_s_ok((select w from public.szf_siege_state where week = w0) = 11 and public.szf_siege_g_for(w0 + 1) = 22 and public.szf_siege_g_for(w0) = 12
                    and public.szf_siege_fortcap(public.szf_siege_g_for(w0 + 1)) = 9, 'W → 다음 주 G');
            select judged_at into v_j1 from public.szf_siege_state where week = w0;
            perform public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((select judged_at from public.szf_siege_state where week = w0) = v_j1, '판정은 한 번만');
            -- 빛이 오기 전(22:00:00)에는 점수를 안 낸 손님에게 이어받은 성채가 아직 옛 주인이고, 오고 나면(22:11) 시즌 첫 주의 판정 직후에도 새 주인이 보인다
            perform pg_temp.szf_s_as(null);
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((v -> 'keeps' -> 0 ->> 'owner') is null and (v -> 'keeps' -> 0 ->> 'pending')::boolean and (v -> 'held' ->> 'commons')::int = 0
                    and (v -> 'kw' ->> 'commons')::int = 0, '빛이 오는 중: 주인·가진 수·시즌 누적 모두 옛 값');
            perform pg_temp.szf_s_clock(w0, 6, 22, 11, 0);
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok(v ->> 'phase' = 'judged' and (v -> 'keeps' -> 0 ->> 'owner') = 'commons' and (v -> 'keeps' -> 3 ->> 'owner') = 'choir'
                    and (v -> 'held' ->> 'commons')::int = 1 and (v -> 'kw' ->> 'commons')::int = 1 and not (v -> 'keeps' -> 0 ->> 'pending')::boolean, '시즌 첫 주 판정 직후에도 새 주인이 보인다');
            -- 다음 주 월요일: 수령 · 선포 · 보강 · 방어진 · 성채 몫
            perform pg_temp.szf_s_clock(w0 + 1, 0, 9, 0, 0);
            perform pg_temp.szf_s_as(ua);
            r := public.szf_siege_claim(w0);
            n := n + pg_temp.szf_s_ok((r -> 'muster' ->> 'base')::int = 1 and (r -> 'muster' ->> 'bonus')::int = 2
                    and (r ->> 'pods')::int = 3 + (r -> 'muster' ->> 'support')::int and r ->> 'bloc' = 'commons', '참가 포드: 기본 1 + 이어받은 성채에서 8점 이상 2');
            n := n + pg_temp.szf_s_err('select public.szf_siege_claim(' || w0 || ')', 'szf:claimed');
            perform pg_temp.szf_s_as(ud);
            n := n + pg_temp.szf_s_err('select public.szf_siege_claim(' || w0 || ')', 'szf:no_part');          -- 5점: 6점 미만
            perform pg_temp.szf_s_as(uc);
            n := n + pg_temp.szf_s_err('select public.szf_siege_claim(' || w0 || ')', 'szf:no_part');          -- 비축만 6점: 함대전·비행 3점 미만
            perform pg_temp.szf_s_as(ug);
            n := n + pg_temp.szf_s_ok((public.szf_siege_claim(w0) ->> 'pods')::int >= 1, '8점(함대전 5 + 실시간 3)은 참가 포드');
            perform pg_temp.szf_s_as(ub);
            n := n + pg_temp.szf_s_err('select public.szf_siege_vote(3)', 'szf:no_vote');
            perform pg_temp.szf_s_as(ua);
            n := n + pg_temp.szf_s_ok((select owner from public.szf_keep where sec = 2) = 'commons' and (select keeper_uid from public.szf_keep where sec = 2) = ua, '성채 2 는 우리 연합 · 성채지기 = 나');
            begin r := public.szf_siege_vote(3); n := n + pg_temp.szf_s_ok((r ->> 'sec')::int = 3 and (r ->> 'target')::int = 3, '선포는 방금 표가 반영된 임시 목표를 돌려준다');
            exception when others then n := n + pg_temp.szf_s_ok(false, '선포가 막히면 안 된다: ' || sqlerrm); end;
            n := n + pg_temp.szf_s_err('select public.szf_siege_vote(2)', 'szf:own_keep');
            r := public.szf_siege_fort(2, 1);
            n := n + pg_temp.szf_s_ok((r ->> 'fort')::int = 1 and (r ->> 'cap')::int = 9, '보강(한도는 다음 주 G 에서)');
            r := public.szf_siege_fort(2, 30);
            n := n + pg_temp.szf_s_ok((r ->> 'fort')::int = 9 and (r ->> 'added')::int = 8, '보강은 한도에서 멈춘다');
            n := n + pg_temp.szf_s_err('select public.szf_siege_fort(2, 1)', 'szf:cap');
            r := public.szf_siege_preset(2, 2);
            n := n + pg_temp.szf_s_ok((r ->> 'preset')::int = 2, '방어진');
            r := public.szf_keep_share();
            n := n + pg_temp.szf_s_ok((r ->> 'pods')::int = 1, '성채 몫');
            n := n + pg_temp.szf_s_err('select public.szf_keep_share()', 'szf:claimed');
            -- 읽기: 계정 id 는 어디에도 없고 성채지기는 닉네임만 · '오프라인으로 표시'한 성채지기는 가린다
            perform pg_temp.szf_s_as(null);
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok(v::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' and (v -> 'keeps' -> 0 -> 'keeper' ->> 'nickname') like 'SgA%'
                    and (v -> 'last' -> 'results' -> 0 -> 'keeper' ->> 'nickname') like 'SgA%', '전황에 계정 id 가 없다 · 성채지기는 닉네임만');
            if v_ms_col then
                update public.profiles set manual_status = 'offline' where id = ua;
                v := public.szf_siege_view();
                n := n + pg_temp.szf_s_ok((v -> 'keeps' -> 0 -> 'keeper') = 'null'::jsonb and (v -> 'last' -> 'results' -> 0 -> 'keeper') = 'null'::jsonb, '오프라인 표시 성채지기는 가린다');
                update public.profiles set manual_status = 'online' where id = ua;
            end if;

            -- 표 재료 한 벌(가짜 계정으로 직접 넣는다): 여덟 기둥 · 꼬리 240 · 손님 몫이 점수 함수(score)와 같은 값을 내는가
            for k0 in 1 .. 8 loop
                insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts)
                    select 4999, s.sec, 'commons', 'a', xs[k0], 99999, 500 from (values (2), (3), (4), (5)) s (sec);
                insert into public.szf_siege_pts values (4999, 2, 'league', 'a', xs[k0], 99999, 500);
            end loop;
            insert into public.szf_siege_pts values (4999, 3, 'commons', 'a', xs[9], 99999, 100), (4999, 4, 'commons', 'a', xs[9], 99999, 239), (4999, 5, 'commons', 'a', xs[9], 99999, 240);
            insert into public.szf_siege_pts values (4999, 2, 'league', 'a', xs[9], 99999, 100), (4999, 2, 'league', 'a', xs[10], 99999, 141);
            -- 리그 성채 3 = 아홉 명(10..2) · 성채 4 = 여덟 명(10..3) — 위의 성채 2 는 여덟 기둥 + 꼬리 241(두 사람)
            for k0 in 1 .. 9 loop
                insert into public.szf_siege_pts values (4999, 3, 'league', 'a', xs[k0], 99999, 11 - k0);
            end loop;
            for k0 in 1 .. 8 loop
                insert into public.szf_siege_pts values (4999, 4, 'league', 'a', xs[k0], 99999, 11 - k0);
            end loop;
            insert into public.szf_siege_pts values (4999, 2, 'assembly', 'a', xs[1], 99999, 20), (4999, 2, 'assembly', 'a', xs[2], 99999, 6);
            insert into public.szf_siege_guest values (4999, 99999, 2, 'assembly', 'a', 6), (4999, 99998, 2, 'assembly', 'a', 6);     -- 손님 몫은 날마다 한 줄이어도 한 사람
            n := n + pg_temp.szf_s_ok(public.szf_siege_pillars(4999, 2, 'commons', 'a') = 2185500 and public.szf_siege_pillars(4999, 2, 'commons', 'a') = public.szf_siege_score(array_fill(500, array[8]))
                    and public.szf_siege_pillars(4999, 3, 'commons', 'a') = 2195500 and public.szf_siege_pillars(4999, 3, 'commons', 'a') = public.szf_siege_score(array_fill(500, array[8]) || 100)
                    and public.szf_siege_pillars(4999, 4, 'commons', 'a') = 2209400 and public.szf_siege_pillars(4999, 4, 'commons', 'a') = public.szf_siege_score(array_fill(500, array[8]) || 239)
                    and public.szf_siege_pillars(4999, 5, 'commons', 'a') = 2209500 and public.szf_siege_pillars(4999, 5, 'commons', 'a') = public.szf_siege_score(array_fill(500, array[8]) || 240),
                    '기둥 계산 = 점수 함수: 꼬리 없음 · 100 · 239 · 240');
            n := n + pg_temp.szf_s_ok(public.szf_siege_pillars(4999, 2, 'league', 'a') = 2209500 and public.szf_siege_pillars(4999, 2, 'league', 'a') = public.szf_siege_score(array_fill(500, array[8]) || array[100, 141])
                    and public.szf_siege_score(array_fill(500, array[8]) || 241) = 2209500, '꼬리는 240 에서 멈춘다(241 은 240 과 같다)');
            n := n + pg_temp.szf_s_ok(public.szf_siege_pillars(4999, 3, 'league', 'a') = 31975 and public.szf_siege_pillars(4999, 3, 'league', 'a') = public.szf_siege_score(array[10, 9, 8, 7, 6, 5, 4, 3, 2])
                    and public.szf_siege_pillars(4999, 4, 'league', 'a') = 31775 and public.szf_siege_pillars(4999, 4, 'league', 'a') = public.szf_siege_score(array[10, 9, 8, 7, 6, 5, 4, 3]), '기둥 여덟 명 · 아홉 명');
            n := n + pg_temp.szf_s_ok(public.szf_siege_pillars(4999, 2, 'assembly', 'a') = 31946 and public.szf_siege_pillars(4999, 2, 'assembly', 'a') = public.szf_siege_score(array[20, 6, 12])
                    and public.szf_siege_pillars(4999, 2, 'assembly', 'a', null, array[xs[1]]) = public.szf_siege_score(array[6, 12])
                    and public.szf_siege_pillars(4999, 2, 'commons', 'a', null, array[xs[1]]) = public.szf_siege_score(array_fill(500, array[7])), '손님 몫은 한 사람 · 정지 계정은 뺀다');

            -- 판정 값 시험 두 주(둘 다 시즌 첫 주 = 모두 중립, G 12): 같은 점수 두 연합의 동률 · 공격 = 수비 동률 · 정지 계정 · 아홉 번째부터의 꼬리 · W 에서 정지 계정 제외
            --   4020 성채 5: 리그와 의회의 무인 함대 값이 같고(18984) 각 8점 → 공격이 같다(26984). 동률은 해시가 작은 쪽(리그, 순서가 앞)이 이어받는다
            insert into public.szf_siege_target values (4020, 'league', 5), (4020, 'assembly', 5);
            insert into public.szf_siege_pts values (4020, 5, 'league', 'a', xs[1], 20458 + 7 * 4020 + 5, 8), (4020, 5, 'assembly', 'a', xs[2], 20458 + 7 * 4020 + 5, 8);
            --   4148 성채 3: 리그 무인 함대 1200 + 18점 = 19200 = 중립 수비대 → 같으면 그대로. 성채 2: 열한 명(꼬리 36) · 성채 4: 정지 계정 30점은 세지 않는다
            insert into public.szf_siege_target values (4148, 'commons', 2), (4148, 'league', 3), (4148, 'assembly', 4), (4148, 'choir', 5);
            for k0 in 1 .. 11 loop
                insert into public.szf_siege_pts values (4148, 2, 'commons', 'a', xs[k0], 20458 + 7 * 4148 + 5, 32 - 2 * k0);
            end loop;
            insert into public.szf_siege_pts values (4148, 3, 'league', 'a', xs[12], 20458 + 7 * 4148 + 5, 18), (4148, 4, 'assembly', 'a', xs[13], 20458 + 7 * 4148 + 5, 5);
            insert into public.szf_siege_me values (xs[12], 4148, 20458 + 7 * 4148 + 5, 'league', 18, 0, 0, 0, 0), (xs[13], 4148, 20458 + 7 * 4148 + 5, 'assembly', 5, 0, 0, 0, 0);
            if v_ban_col then
                insert into public.szf_siege_pts values (4148, 4, 'assembly', 'a', xs[20], 20458 + 7 * 4148 + 5, 30);
                insert into public.szf_siege_me values (xs[20], 4148, 20458 + 7 * 4148 + 5, 'assembly', 30, 0, 0, 0, 0);
            end if;
            perform pg_temp.szf_s_as(null);
            perform pg_temp.szf_s_clock(4020, 6, 22, 0, 1);
            perform public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((select atk_bloc = 'league' and new_owner = 'league' and atk_milli = 26984 and flipped from public.szf_siege_result where week = 4020 and sec = 5), '공격 동률: 해시가 작은 연합(순서가 앞)이 이어받는다');
            n := n + pg_temp.szf_s_ok((select judged_at from public.szf_siege_state where week = 4020) = public.szf_siege_judge_ts(4020), '판정 시각 = 예정된 시각(첫 호출이 늦게 와도)');
            perform pg_temp.szf_s_clock(4148, 6, 22, 0, 1);
            perform public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((select atk_milli = 19200 and def_milli = 19200 and not flipped and new_owner is null and atk_bloc = 'league' from public.szf_siege_result where week = 4148 and sec = 3),
                    '공격 = 수비면 그대로(중립)');
            n := n + pg_temp.szf_s_ok((select atk_milli = 14688 + 110860 and flipped and new_owner = 'commons' and keeper_uid = xs[1] from public.szf_siege_result where week = 4148 and sec = 2),
                    '열한 명: 기둥 여덟 + 꼬리 36 (125548)');
            n := n + pg_temp.szf_s_ok((select atk_milli = 8492 and def_milli = 19200 and not flipped and keeper_uid is null from public.szf_siege_result where week = 4148 and sec = 4),
                    '정지 계정의 30점은 세지 않는다(3492 + 5000)');
            n := n + pg_temp.szf_s_ok((select w from public.szf_siege_state where week = 4148) = 2, 'W 에서 정지 계정은 빠진다');

            -- 전황 어깨너머 표(R1-F2) — 새 주(4200 = 시즌 첫 주)에서: ttl 안에서는 다시 만들지 않고 · 내 점수는 바로 보이며 · 목표 얼리기와 판정이 같은 트랜잭션에서 표를 무효로 만들고 ·
            --   날이 바뀌거나 ttl 이 지나면 새로 만들고 · 가림은 표에 굽지 않고 읽을 때 씌운다
            update public.szf_siege_snap set ttl_ms = 60000;
            perform pg_temp.szf_s_clock(4200, 2, 10, 0, 0);
            perform pg_temp.szf_s_as(null);
            v := public.szf_siege_view();                                          -- 밀린 판정을 채우고 평시 표를 만든다
            n := n + pg_temp.szf_s_ok((select valid and phase = 'peace' and week = 4200 and (data ->> 'support') is not distinct from public.szf_siege_support_now() from public.szf_siege_snap), '평시 표');
            select inv into v_inv0 from public.szf_siege_snap;
            perform pg_temp.szf_s_clock(4200, 5, 1, 0, 0);
            perform public.szf_siege_tick();
            n := n + pg_temp.szf_s_ok((select not valid and inv > v_inv0 from public.szf_siege_snap) and exists (select 1 from public.szf_siege_target where week = 4200), '목표 얼리기는 같은 트랜잭션에서 표를 무효로 만든다');
            select sec into v_tc from public.szf_siege_target where week = 4200 and bloc = 'commons';
            select sec into v_tl from public.szf_siege_target where week = 4200 and bloc = 'league';
            perform pg_temp.szf_s_as(ua);
            v := public.szf_siege_view();
            select gen into v_gen0 from public.szf_siege_snap;
            v_x := (v -> 'keeps' -> (v_tc - 2) -> 'atk' ->> 'commons')::bigint;
            n := n + pg_temp.szf_s_ok(v_x is not null and (select valid and phase = 'siege' and jsonb_typeof(data -> 'p') = 'object' from public.szf_siege_snap), '성채전 표: 우리 연합 숫자는 보인다');
            insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values (4200, v_tc, 'commons', 'a', xs[1], 20458 + 7 * 4200 + 5, 12);
            perform pg_temp.szf_s_as(ub);
            r := public.szf_siege_add('a', v_tc, 'fleet', true);
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((r ->> 'pts_today')::int = 5 and (v -> 'my' ->> 'pts_today')::int = 5 and (v -> 'my' ->> 'pts_week')::int = 5
                    and (v -> 'keeps' -> (v_tc - 2) -> 'atk' ->> 'commons')::bigint = v_x and (select gen from public.szf_siege_snap) = v_gen0,
                    'ttl 안: 내 점수는 바로 · 공유 막대는 그대로 · 다시 만들지 않는다');
            for i in 1 .. 5 loop perform public.szf_siege_view(); end loop;
            n := n + pg_temp.szf_s_ok((select gen from public.szf_siege_snap) = v_gen0, '여섯 번 불러도 표는 다시 만들어지지 않는다');
            update public.szf_siege_snap set built_at = built_at - interval '2 minutes';
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((select gen from public.szf_siege_snap) = v_gen0 + 1 and (v -> 'keeps' -> (v_tc - 2) -> 'atk' ->> 'commons')::bigint > v_x, 'ttl 이 지나면 새로 만든다(새 점수가 막대에 반영)');
            n := n + pg_temp.szf_s_ok(public.szf_siege_snap_fits((select z from public.szf_siege_snap z), 4200, 20458 + 7 * 4200 + 5, 'siege', (select jsonb_object_agg(t.bloc, t.sec) from public.szf_siege_target t where t.week = 4200),
                    public.szf_siege_owners(4200), true)
                    and not public.szf_siege_snap_fits((select z from public.szf_siege_snap z), 4200, 20458 + 7 * 4200 + 6, 'siege', (select jsonb_object_agg(t.bloc, t.sec) from public.szf_siege_target t where t.week = 4200),
                    public.szf_siege_owners(4200), true), '표는 그려진 날에만 맞는다');
            perform pg_temp.szf_s_clock(4200, 6, 0, 30, 0);
            select gen into v_gen0 from public.szf_siege_snap;
            perform public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((select gen from public.szf_siege_snap) = v_gen0 + 1, '날이 바뀌면 ttl 안이어도 새로 만든다');
            perform pg_temp.szf_s_clock(4200, 6, 11, 59, 59);
            perform pg_temp.szf_s_as(ua);
            v := public.szf_siege_view();
            select gen into v_gen0 from public.szf_siege_snap;
            n := n + pg_temp.szf_s_ok(not (v ->> 'hidden')::boolean and (v -> 'keeps' -> (v_tl - 2) -> 'atk' ->> 'league') is not null and (v -> 'keeps' -> (v_tc - 2) -> 'atk' ->> 'commons') is not null,
                    '일요일 정오 전: 남의 숫자도 보인다');
            perform pg_temp.szf_s_clock(4200, 6, 12, 0, 0);
            v := public.szf_siege_view();
            n := n + pg_temp.szf_s_ok((select gen from public.szf_siege_snap) = v_gen0 and (v ->> 'hidden')::boolean
                    and (v -> 'keeps' -> (v_tl - 2) -> 'atk' ->> 'league') is null and (v -> 'keeps' -> (v_tc - 2) -> 'atk' ->> 'commons') is not null,
                    '가림은 읽을 때 씌운다: 정오 전에 만든 표를 그대로 쓰면서 남의 숫자만 가려진다');
            select inv into v_inv0 from public.szf_siege_snap;
            perform pg_temp.szf_s_clock(4200, 6, 22, 0, 0);
            perform public.szf_siege_tick();
            n := n + pg_temp.szf_s_ok((select not valid and inv > v_inv0 from public.szf_siege_snap) and exists (select 1 from public.szf_siege_state where week = 4200), '판정은 같은 트랜잭션에서 표를 무효로 만든다');

            -- ===== 규칙을 값으로 못 박는 구간(검토 3차 R2-F1): 규칙 하나가 한 칸만 틀어져도 아래 어느 한 줄이 깨진다 =====
            -- 순수 함수: 수비 편 무인 함대 · 지원 연합 · 도전자 비교 · 시즌 첫 주의 자동 목표 가림
            n := n + pg_temp.szf_s_ok(public.szf_siege_drone(12, 0, 2, 'league', 'd') = 3360 and public.szf_siege_drone(30, 0, 2, 'league', 'd') = 8400, '무인 함대 수비 편 골든 값');
            n := n + pg_temp.szf_s_ok(public.szf_siege_support_of(array[5, 3, 4, 9]) = 'league' and public.szf_siege_support_of(array[5, 3, 3, 9]) is null
                    and public.szf_siege_support_of(array[2, 9, 9, 1]) = 'choir' and public.szf_siege_support_of(array[4, 4, 4, 4]) is null, '지원 연합 = 사람이 가장 적은 한 곳(동률이면 없음)');
            n := n + pg_temp.szf_s_ok(public.szf_siege_chal_better(6, 9, 9, 5, 0, 0) and not public.szf_siege_chal_better(4, 0, 0, 5, 3, 3)
                    and public.szf_siege_chal_better(5, 1, 99, 5, 2, 1) and not public.szf_siege_chal_better(5, 2, 1, 5, 1, 99)
                    and public.szf_siege_chal_better(5, 1, 3, 5, 1, 9) and not public.szf_siege_chal_better(5, 1, 9, 5, 1, 3) and not public.szf_siege_chal_better(5, 1, 3, 5, 1, 3),
                    '도전자 비교: 점수 → 덜 가진 쪽 → 작은 해시 → 먼저 온 쪽');
            n := n + pg_temp.szf_s_ok(public.szf_siege_auto(4204, 0, array['commons', 'commons', 'commons', 'commons']) = 2
                    and public.szf_siege_auto(4205, 0, array['commons', 'commons', 'commons', 'commons']) is null
                    and public.szf_siege_auto(4205, 1, array['commons', 'commons', 'commons', 'commons']) = 4, '자동 목표: 시즌 첫 주는 주인을 보지 않는다');

            -- 4201 주(시즌 안 둘째 주 · G 22): 이어받음 하나(성채 2) · 지켜 냄 셋(성채 3 수비 · 성채 4 동점 수비 · 성채 5 수비 없음)을 실제 표로 판정하고 값을 SZFS 와 같은 값으로 못 박는다
            insert into public.profiles (id, nickname) select xs[k], 'SgY' || substr(md5(xs[k]::text), 1, 8) from generate_series(1, 19) k;
            update public.profiles set profile_complete = true where id = any(xs[1:19]);
            v_kd := 20458 + 7 * 4201 + 5;
            update public.szf_siege_state set w = 11 where week = 4200;
            update public.szf_keep set owner = 'commons', keeper_uid = ua, preset = 2, since_week = 4200 where sec = 2;
            update public.szf_keep set owner = 'league', keeper_uid = uc, preset = 2, since_week = 4199 where sec = 3;
            update public.szf_keep set owner = 'commons', keeper_uid = ub, preset = 0, since_week = 4198 where sec = 4;
            update public.szf_keep set owner = 'assembly', keeper_uid = ud, preset = 1, since_week = 4197 where sec = 5;
            insert into public.szf_siege_target values (4201, 'league', 2), (4201, 'assembly', 2), (4201, 'choir', 3), (4201, 'commons', 5);
            insert into public.szf_siege_fort values (4201, 2, 'commons', 4), (4201, 4, 'commons', 50), (4201, 5, 'assembly', 9);
            insert into public.szf_siege_pts (week, sec, bloc, side, uid, kday, pts) values
                (4201, 2, 'commons', 'd', xs[5], v_kd, 3), (4201, 2, 'commons', 'd', xs[1], v_kd, 7), (4201, 2, 'commons', 'd', xs[2], v_kd, 7),
                (4201, 2, 'league', 'a', xs[3], v_kd, 40), (4201, 2, 'league', 'a', xs[4], v_kd, 40), (4201, 2, 'league', 'a', xs[6], v_kd, 12),
                (4201, 2, 'league', 'a', xs[11], v_kd, 8), (4201, 2, 'league', 'a', xs[12], v_kd, 7),
                (4201, 2, 'assembly', 'a', xs[7], v_kd, 15), (4201, 2, 'assembly', 'a', xs[8], v_kd, 9),
                (4201, 3, 'choir', 'a', xs[9], v_kd, 3), (4201, 3, 'league', 'd', xs[10], v_kd, 5),
                (4201, 4, 'commons', 'd', xs[1], v_kd, 8), (4201, 4, 'commons', 'd', xs[2], v_kd, 8), (4201, 4, 'commons', 'd', xs[14], v_kd, 8),
                (4201, 5, 'commons', 'a', xs[13], v_kd, 2);
            insert into public.szf_siege_guest values (4201, v_kd, 2, 'assembly', 'a', 6);
            insert into public.szf_siege_me (uid, week, kday, bloc, pts, stock_pts, convoy) values
                (xs[1], 4201, v_kd, 'commons', 8, 0, 0), (xs[2], 4201, v_kd, 'commons', 8, 0, 0), (xs[14], 4201, v_kd, 'commons', 8, 0, 0),
                (xs[3], 4201, v_kd, 'league', 24, 0, 0), (xs[4], 4201, v_kd, 'league', 24, 0, 0), (xs[6], 4201, v_kd, 'league', 12, 0, 0),
                (xs[11], 4201, v_kd, 'league', 8, 0, 0), (xs[12], 4201, v_kd, 'league', 7, 0, 0), (xs[5], 4201, v_kd, 'commons', 3, 0, 0),
                (xs[7], 4201, v_kd, 'assembly', 15, 0, 0), (xs[8], 4201, v_kd, 'assembly', 9, 0, 0), (xs[9], 4201, v_kd, 'choir', 3, 0, 0),
                (xs[10], 4201, v_kd, 'league', 5, 0, 0), (xs[13], 4201, v_kd, 'commons', 2, 0, 0),
                (xs[15], 4201, v_kd, 'commons', 2, 0, 1), (xs[16], 4201, v_kd, 'commons', 5, 0, 0), (xs[17], 4201, v_kd, 'commons', 6, 0, 0),
                (xs[18], 4201, v_kd, 'commons', 6, 4, 0), (xs[19], 4201, v_kd, 'commons', 6, 3, 0),
                (ua, 4201, v_kd, 'commons', 3, 0, 0), (ub, 4201, v_kd, 'commons', 2, 0, 0), (uc, 4201, v_kd, 'league', 2, 0, 1);
            perform pg_temp.szf_s_clock(4201, 6, 22, 0, 1);
            perform public.szf_siege_tick();
            n := n + pg_temp.szf_s_ok((select g = 22 and flipped and old_owner = 'commons' and new_owner = 'league' and atk_bloc = 'league' and atk_milli = 127768 and def_milli = 47832 and garrison_milli = 25000
                        and keeper_uid = (select u from unnest(array[xs[3], xs[4]]) u order by u limit 1) from public.szf_siege_result where week = 4201 and sec = 2),
                    '판정 값 성채 2: 이어받음 · 공격 127768(따라잡기 · 손님 몫 포함 두 도전자 중 높은 쪽) · 수비 47832(보강 4 · 수비 무인 함대 · 기둥) · 성채지기 = 점수가 같으면 uid 가 작은 쪽');
            n := n + pg_temp.szf_s_ok((select not flipped and new_owner = 'league' and atk_bloc = 'choir' and atk_milli = 30754 and def_milli = 34454 and garrison_milli = 24000 and keeper_uid = xs[10]
                        from public.szf_siege_result where week = 4201 and sec = 3), '판정 값 성채 3: 지켜 냄 · 수비 쪽 따라잡기가 걸린다 · 성채지기 = 가장 많이 막은 사람');
            n := n + pg_temp.szf_s_ok((select not flipped and new_owner = 'commons' and atk_bloc is null and atk_milli = 0 and def_milli = 56214 and garrison_milli = 30000
                        and keeper_uid = (select u from unnest(array[xs[1], xs[2], xs[14]]) u order by u limit 1) from public.szf_siege_result where week = 4201 and sec = 4),
                    '판정 값 성채 4: 보강은 한도(9)에서 잘린다 · 수비가 동점이면 uid 가 작은 쪽이 성채지기');
            n := n + pg_temp.szf_s_ok((select not flipped and new_owner = 'assembly' and atk_bloc = 'commons' and atk_milli = 32844 and def_milli = 36277 and garrison_milli = 33000 and keeper_uid = ud
                        from public.szf_siege_result where week = 4201 and sec = 5), '판정 값 성채 5: 막은 사람이 없으면 성채지기는 그대로');
            n := n + pg_temp.szf_s_ok((select k.preset = 1 and k.since_week = 4201 and k.owner = 'league' from public.szf_keep k where k.sec = 2)
                    and (select k.preset = 2 and k.since_week = 4199 from public.szf_keep k where k.sec = 3)
                    and (select k.preset = 0 and k.since_week = 4198 from public.szf_keep k where k.sec = 4), '방어진: 이어받으면 기본(1)으로 · 지켜 내면 그대로');
            n := n + pg_temp.szf_s_ok((select w = 20 and g = 22 from public.szf_siege_state where week = 4201) and public.szf_siege_g_for(4202) = 30, 'W = 3점 이상(비축선 포함) 낸 계정 20 → 다음 주 G 30');

            -- 수령: 기본 6점(핵심 3점) · 이어받거나 지켜 낸 성채에서 정확히 8점이면 +2 · 7점은 +0
            perform pg_temp.szf_s_as(xs[11]); r := pg_temp.szf_s_try('select public.szf_siege_claim(4201)');
            n := n + pg_temp.szf_s_ok((r -> 'muster' ->> 'base')::int = 1 and (r -> 'muster' ->> 'bonus')::int = 2 and r ->> 'bloc' = 'league'
                    and (r -> 'muster' ->> 'support')::int = (case when (select support from public.szf_siege_state where week = 4201) is not distinct from 'league' then 1 else 0 end), '수령: 이어받은 성채에서 정확히 8점 = 기본 1 + 보너스 2');
            perform pg_temp.szf_s_as(xs[12]); r := pg_temp.szf_s_try('select public.szf_siege_claim(4201)');
            n := n + pg_temp.szf_s_ok((r -> 'muster' ->> 'base')::int = 1 and (r -> 'muster' ->> 'bonus')::int = 0, '수령: 7점은 보너스 없음');
            perform pg_temp.szf_s_as(xs[1]); r := pg_temp.szf_s_try('select public.szf_siege_claim(4201)');
            n := n + pg_temp.szf_s_ok((r -> 'muster' ->> 'base')::int = 1 and (r -> 'muster' ->> 'bonus')::int = 2 and r ->> 'bloc' = 'commons', '수령: 지켜 낸 성채에서 정확히 8점도 보너스 2');
            perform pg_temp.szf_s_as(xs[17]); r := pg_temp.szf_s_try('select public.szf_siege_claim(4201)');
            n := n + pg_temp.szf_s_ok((r -> 'muster' ->> 'base')::int = 1 and (r -> 'muster' ->> 'bonus')::int = 0, '수령: 정확히 6점(핵심 6)은 기본 1');
            perform pg_temp.szf_s_as(xs[19]); r := pg_temp.szf_s_try('select public.szf_siege_claim(4201)');
            n := n + pg_temp.szf_s_ok((r -> 'muster' ->> 'base')::int = 1, '수령: 6점 중 비축 3 = 핵심 3 은 기본 1');
            perform pg_temp.szf_s_as(xs[16]); n := n + pg_temp.szf_s_err('select public.szf_siege_claim(4201)', 'szf:no_part');       -- 5점
            perform pg_temp.szf_s_as(xs[18]); n := n + pg_temp.szf_s_err('select public.szf_siege_claim(4201)', 'szf:no_part');       -- 6점이지만 핵심 2
            perform pg_temp.szf_s_as(xs[15]); n := n + pg_temp.szf_s_err('select public.szf_siege_claim(4201)', 'szf:no_part');       -- 2 + 비축선 1 = 3

            -- 선포: 지난 주 3점 이상(비축선 포함)만. 2점은 안 된다
            perform pg_temp.szf_s_clock(4202, 0, 9, 0, 0);
            perform pg_temp.szf_s_as(ua);
            n := n + pg_temp.szf_s_ok((pg_temp.szf_s_try('select public.szf_siege_vote(3)') ->> 'ok')::boolean, '선포: 지난 주 정확히 3점은 한 표');
            perform pg_temp.szf_s_as(ub);
            n := n + pg_temp.szf_s_err('select public.szf_siege_vote(3)', 'szf:no_vote');
            perform pg_temp.szf_s_as(uc);
            n := n + pg_temp.szf_s_ok((pg_temp.szf_s_try('select public.szf_siege_vote(4)') ->> 'ok')::boolean, '선포: 2점 + 비축선 1 = 3점은 한 표');

            -- 시즌 포드: 3점 이상 낸 주가 정확히 2주면 2(+1 은 성채×주 최다 연합) · 1주면 없음
            insert into public.szf_siege_me (uid, week, kday, bloc, pts) values (xs[1], 4202, 20458 + 7 * 4202 + 5, 'commons', 3), (xs[7], 4202, 20458 + 7 * 4202 + 5, 'assembly', 3);
            insert into public.szf_siege_pts values (4199, 2, 'commons', 'a', xs[19], v_kd, 1);                         -- 판정 뒤에 청소가 도는지 보는 표지(아래)
            perform pg_temp.szf_s_clock(4203, 6, 22, 0, 1);
            perform public.szf_siege_tick();
            n := n + pg_temp.szf_s_ok(not exists (select 1 from public.szf_siege_pts where week = 4199 and uid = xs[19]), '청소는 판정이 끝난 뒤에 돈다(새 판정 주 기준)');
            perform pg_temp.szf_s_as(xs[1]); r := pg_temp.szf_s_try('select public.szf_siege_claim(4203)');
            n := n + pg_temp.szf_s_ok((r -> 'season' ->> 'qualifying')::int = 2 and (r -> 'season' ->> 'pods')::int = 2 and not (r -> 'season' ->> 'top')::boolean
                    and (r ->> 'pods')::int = 2 and r ->> 'bloc' = 'commons', '시즌 포드: 3점 이상 낸 주 2주 = 2');
            perform pg_temp.szf_s_as(xs[7]); r := pg_temp.szf_s_try('select public.szf_siege_claim(4203)');
            n := n + pg_temp.szf_s_ok((r -> 'season' ->> 'qualifying')::int = 2 and (r -> 'season' ->> 'pods')::int = 3 and (r -> 'season' ->> 'top')::boolean
                    and (r ->> 'pods')::int = 3 and r ->> 'bloc' = 'assembly', '시즌 포드: 성채×주가 가장 많은 연합이면 +1');
            perform pg_temp.szf_s_as(xs[2]); n := n + pg_temp.szf_s_err('select public.szf_siege_claim(4203)', 'szf:no_part');       -- 3점 이상 낸 주가 1주

            -- 기회 청소의 경계: 점수 행은 판정된 4주(m-3 이상)만 · 한도·목표·표·보강·손님·실시간은 8주(m-7) · 결과·표지·수령은 13주(m-12) · 성채 몫은 60일. 경계 바로 안쪽은 남고 바로 바깥은 지워진다
            select max(week) into v_m from public.szf_siege_state;
            insert into public.szf_siege_pts values (v_m - 4, 2, 'commons', 'a', xs[19], v_kd, 1), (v_m - 3, 2, 'commons', 'a', xs[19], v_kd, 1);
            insert into public.szf_siege_me (uid, week, kday, bloc) values (xs[19], v_m - 8, 1, 'commons'), (xs[19], v_m - 7, 1, 'commons');
            insert into public.szf_siege_guest (week, kday, sec, bloc, side) values (v_m - 8, 1, 2, 'commons', 'a'), (v_m - 7, 1, 2, 'commons', 'a');
            insert into public.szf_siege_live (week, kday, room_hash, uid, won) values (v_m - 8, 1, 'markerRoom1', xs[19], true), (v_m - 7, 1, 'markerRoom1', xs[19], true);
            insert into public.szf_siege_vote values (v_m - 8, xs[19], 'commons', 2), (v_m - 7, xs[19], 'commons', 2);
            insert into public.szf_siege_target values (v_m - 8, 'commons', 2), (v_m - 7, 'commons', 2) on conflict do nothing;      -- 앞선 판정이 이미 목표를 얼려 둔 주도 있다
            insert into public.szf_siege_fort values (v_m - 8, 2, 'commons', 1), (v_m - 7, 2, 'commons', 1) on conflict do nothing;
            insert into public.szf_siege_result (week, sec, g, flipped, closed_at) values (v_m - 13, 2, 12, false, now()), (v_m - 12, 2, 12, false, now());
            insert into public.szf_siege_claims values (v_m - 13, xs[19], 1), (v_m - 12, xs[19], 1);
            insert into public.szf_siege_state (week, judged_at, g) values (v_m - 13, now(), 12), (v_m - 12, now(), 12);
            insert into public.szf_siege_share values (xs[19], public.szf_day() - 61), (xs[18], public.szf_day() - 60);
            perform public.szf_siege_housekeep();
            n := n + pg_temp.szf_s_ok(not exists (select 1 from public.szf_siege_pts where week = v_m - 4 and uid = xs[19]) and exists (select 1 from public.szf_siege_pts where week = v_m - 3 and uid = xs[19]), '청소 경계: 점수 행 m-3');
            n := n + pg_temp.szf_s_ok(not exists (select 1 from public.szf_siege_me where week = v_m - 8 and uid = xs[19]) and exists (select 1 from public.szf_siege_me where week = v_m - 7 and uid = xs[19])
                    and not exists (select 1 from public.szf_siege_guest where week = v_m - 8) and exists (select 1 from public.szf_siege_guest where week = v_m - 7)
                    and not exists (select 1 from public.szf_siege_live where week = v_m - 8) and exists (select 1 from public.szf_siege_live where week = v_m - 7)
                    and not exists (select 1 from public.szf_siege_vote where week = v_m - 8) and exists (select 1 from public.szf_siege_vote where week = v_m - 7)
                    and not exists (select 1 from public.szf_siege_target where week = v_m - 8) and exists (select 1 from public.szf_siege_target where week = v_m - 7)
                    and not exists (select 1 from public.szf_siege_fort where week = v_m - 8) and exists (select 1 from public.szf_siege_fort where week = v_m - 7), '청소 경계: 한도·손님·실시간·선포·목표·보강 m-7');
            n := n + pg_temp.szf_s_ok(not exists (select 1 from public.szf_siege_result where week = v_m - 13) and exists (select 1 from public.szf_siege_result where week = v_m - 12)
                    and not exists (select 1 from public.szf_siege_claims where week = v_m - 13) and exists (select 1 from public.szf_siege_claims where week = v_m - 12)
                    and not exists (select 1 from public.szf_siege_state where week = v_m - 13) and exists (select 1 from public.szf_siege_state where week = v_m - 12)
                    and not exists (select 1 from public.szf_siege_share where uid = xs[19]) and exists (select 1 from public.szf_siege_share where uid = xs[18]), '청소 경계: 결과·수령·표지 m-12 · 성채 몫 60일');
        end if;
        raise exception 'szf_siege_selftest_done' using errcode = 'SZF02';
    exception when sqlstate 'SZF02' then
        null;
    end;
    perform set_config('szf.siege_selftest', case when v_full then 'ok ' || n || ' checks (full)'
        else 'ok ' || n || ' checks (no fake users: ' || left(v_err, 60) || ')' end, false);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
end
$selftest$;

drop function if exists pg_temp.szf_s_ok(boolean, text);
drop function if exists pg_temp.szf_s_err(text, text);
drop function if exists pg_temp.szf_s_try(text);
drop function if exists pg_temp.szf_s_as(uuid);
drop function if exists pg_temp.szf_s_ts(int, int, int, int, int);
drop function if exists pg_temp.szf_s_clock(int, int, int, int, int);

commit;

-- 확인: 한 행. selftest 가 'ok … (full)' 이고 나머지가 전부 true 여야 한다
select current_setting('szf.siege_selftest', true) as selftest,
       current_setting('szf.siege_selftest', true) like 'ok % (full)' as selftest_full,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'szf\_siege\_%' or proname = 'szf_keep_share')) >= 30 as funcs_ok,
       (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity
           and (c.relname = 'szf_keep' or c.relname like 'szf\_siege\_%')) = 13 as tables_rls,
       (select string_agg(p.proname, ',' order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace
           and (p.proname like 'szf\_siege\_%' or p.proname = 'szf_keep_share') and has_function_privilege('anon', p.oid, 'execute')) = 'szf_siege_guest,szf_siege_view' as anon_ok,
       not has_table_privilege('anon', 'public.szf_siege_pts', 'select') and not has_function_privilege('anon', 'public.szf_siege_add(text,integer,text,boolean,integer,text)', 'execute') as anon_locked;
