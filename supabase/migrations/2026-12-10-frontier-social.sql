-- =====================================================================
-- Migration: 스페이스-Z 은하 개척 — 사람끼리의 교류 "빛길" (서버)
-- Date:      2026-12-10
-- Spec:      docs/spacez_frontier/SOCIAL.md (§2 가 이 파일의 계약이다)
-- Apply:     Supabase SQL Editor 에 통째로 붙여 넣고 Run. 멱등(다시 돌려도 같다) — begin/commit 으로 감싸
--            끝의 자가 시험이 실패하면 전체가 취소된다. 맨 끝 select 한 행이 확인 결과다.
--
-- 이 파일이 하는 일
--   * szf_ 표 20개(전부 RLS 켜고 정책 없음, anon/authenticated 권한 없음)와 szf_ 함수(SECURITY DEFINER, search_path 고정).
--     클라이언트는 표를 직접 읽지 않는다 — RPC 로만. 카카오 인앱 브라우저의 RLS 직접 SELECT 무음 실패 때문.
--   * 다른 마이그레이션이 적용돼 있다고 가정하지 않는다. is_mp_suspended()·friendships(차단)·profiles.banned_at 은
--     실행 때 있는지 보고(to_regprocedure / to_regclass / pg_attribute), 없으면 없는 대로 통과한다.
--     (plpgsql 은 만들 때 표 참조를 검사하지 않으므로 없는 표는 '실행 때' 터진다 — 그래서 전부 동적 조회 + 자가 시험.)
--   * 계정 식별은 auth.uid() 만. 인자로 받은 id 는 "누구냐"로 쓰지 않는다.
--
-- 결정 사항(SOCIAL.md §2 에도 적혀 있다)
--   * 시계는 한 벌(통제 시간 = 한국 시간 고정, 서머타임 없음): 하루 = floor((epoch + 32400) / 86400), 주 = floor((day − 20458) / 7)
--     (20458 = 2026-01-05 월요일의 날짜 번호), 시즌 = floor(주 / 4)(28일, 월요일 시작). 성채전(SIEGE.md §9)과 같은 시계다.
--   * 연합: 첫 서약은 언제든 · 첫 변경은 무료(바로 — 단 토·일이면 다음 월요일부터) · 그 뒤는 시즌당 1회 + 다음 월요일부터.
--     대기 중인 변경은 bloc_next/bloc_eff_week 에 두고 szf_bloc_of() 가 읽을 때 풀어 준다. 점수 행(contrib·tally·season_part)은 낼 때의 연합을 적는다.
--   * 시간 여행: 시험이 "지금"을 바꿀 수 있게 szf_now() 가 표 szf_clock(1행)을 읽는다. GUC 가 아니라 표인 이유 —
--     표는 anon/authenticated 에게 권한이 없고 RLS 로 막혀 있어 API 로는 못 쓰지만, GUC 는 세션을 가진 누구든 바꿀 수 있다.
--     운영에서는 t 가 null 이라 now() 와 같다.
--   * 악수 코드 = 8자(대문자 + 숫자, 헷갈리는 0 O 1 I L 제외 31자 ≈ 8.5e11). 10분·1회용. 틀린 코드는 예외가 아니라
--     {ok:false,error:'hs_bad'} 로 돌려준다 — 예외로 끝나면 같은 트랜잭션의 시도 횟수가 같이 되돌아가 틀린 횟수를 셀 수 없기 때문.
--     틀린 시도는 szf_hs_fail 에 계정당 10분 20번까지만 허용(넘으면 szf:rate)하고, 코드 공간이 커서 사칭 계정을 여럿 써도 맞히기 어렵다.
--   * 차단 = 기존 friendships(status='blocked', blocked_by). 차단한 사람에게는 szf:blocked, 차단당한 사람에게는 차단 사실이
--     드러나지 않는 실패(hs_bad / not_linked)를 준다(친구 시스템과 같은 원칙).
--   * 실패한 호출은 트랜잭션이 되돌아가 분당 한도 계수도 같이 되돌아간다 — 한도는 '성공한 쓰기' 기준이다. (그래서 세어야 하는
--     실패 — 틀린 악수 코드 — 만 정상 반환으로 처리한다.)
--   * 세계 전선 점수 = 순위 가중 합: 칸(날짜×섹터×연합)에서 많이 낸 순으로 k번째 사람의 점수 ÷ √k 를 더한다. 누가 기여하든 점수는
--     오르기만 한다(합계÷√사람 수는 적게 낸 사람이 점수를 깎아 부계정으로 남의 연합을 깎을 수 있었다). 개인별 값은 szf_contrib 에
--     오늘·어제 것만 남기고 칸 점수는 szf_tally.score 에 쓰기 때 갱신한다.
--   * 차단하는 순간 링크·대기 우편을 끊는다(friendships 트리거). 트리거가 없어도(표가 나중에 생긴 DB) 읽기·악수 때 걸러 낸다.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. 표
-- ---------------------------------------------------------------------
-- 시험용 시계(1행). t 가 null 이면 실제 시각. 운영자 말고는 쓸 수 없다.
create table if not exists public.szf_clock (
    id      int  primary key check (id = 1),
    t       timestamptz,
    hk_rate real not null default 0.02 check (hk_rate between 0 and 1)   -- 쓰기 호출 중 청소가 도는 비율
);
insert into public.szf_clock (id) values (1) on conflict (id) do nothing;

create table if not exists public.szf_pilots (
    uid                 uuid primary key references auth.users (id) on delete cascade,
    bloc                text check (bloc in ('commons', 'league', 'assembly', 'choir')),
    bloc_changed_season int,
    pilot               smallint not null default 0 check (pilot between 0 and 63),
    sec                 smallint not null default 1 check (sec between 1 and 8),
    stars               smallint not null default 0 check (stars between 0 and 141),
    relays              text[]   not null default '{}'
);
-- 예전 판에는 마지막 동기화 시각 칸이 있었다. 접속 시각은 저장하지 않는다.
alter table public.szf_pilots drop column if exists upd;
-- 대기 중인 연합 변경(bloc_eff_week 주부터 bloc_next 가 내 연합) — szf_bloc_of() 가 읽을 때 풀어 준다
alter table public.szf_pilots add column if not exists bloc_next text check (bloc_next in ('commons', 'league', 'assembly', 'choir'));
alter table public.szf_pilots add column if not exists bloc_eff_week int;
-- 정거장 방송 서명용 기기 공개키(P-256 비압축 점 65바이트 = base64url 87자, 패딩 포함 88자). 모양만 본다.
alter table public.szf_pilots add column if not exists pk text check (pk ~ '^[A-Za-z0-9_-]{87}[A-Za-z0-9_=-]?$');
alter table public.szf_pilots add column if not exists pk_at timestamptz;

-- 기기마다 키 하나(한 계정 최대 4개). 키는 '표준 모양'만 받는다: 점 65바이트 = base64url 87자인데 끝 글자의 아래 2비트는 해독기가 무시하는 자리라
-- 같은 키가 끝 글자만 달라진 4가지 표기를 가질 수 있다 — 그 표기로 남의 키를 내 것처럼 올리지 못하도록 87번째 글자를 AEIMQUYcgkosw048 로 제한한다(88번째는 '=' 뿐). 키 한 개는 한 계정에만 속한다(pk 단독 유일 + 앞 87자 유일 — 끝의 패딩 한 글자만 다른 같은 키를 남이 올리지 못하게).
-- seen_at 은 '가장 최근에 쓴 키'를 가리는 기준이다 — 같은 계정 안에서는 항상 늘어나게 올린다(szf_key_set).
-- szf_pilots.pk / pk_at 은 '가장 최근에 쓴 키'를 그대로 따라간다(옛 클라이언트·다른 곳이 읽던 자리).
create table if not exists public.szf_keys (
    uid    uuid not null references auth.users (id) on delete cascade,
    pk     text not null check (pk ~ '^[A-Za-z0-9_-]{86}[AEIMQUYcgkosw048]=?$'),
    set_at timestamptz not null,
    seen_at timestamptz not null,
    primary key (uid, pk)
);
create unique index if not exists szf_keys_pk_uidx on public.szf_keys (pk);
create unique index if not exists szf_keys_pk87_uidx on public.szf_keys (left(pk, 87));
create index if not exists szf_keys_seen_idx on public.szf_keys (uid, seen_at desc);
-- 옛 한 계정 한 키 → 새 표로 옮긴다(멱등). 같은 키를 두 계정이 갖고 있었다면 먼저 올린 쪽이 갖고, 진 쪽은 키가 비는 대신 다음 접속 때 새로 올린다.
insert into public.szf_keys (uid, pk, set_at, seen_at)
    select z.uid, z.pk, coalesce(z.pk_at, now()), coalesce(z.pk_at, now())
      from public.szf_pilots z
     where z.pk is not null and z.pk ~ '^[A-Za-z0-9_-]{86}[AEIMQUYcgkosw048]=?$'
       and not exists (select 1 from public.szf_keys k where k.uid = z.uid and k.pk = z.pk)
     order by z.pk_at nulls last, z.uid
    on conflict do nothing;
update public.szf_pilots z set pk = null, pk_at = null
 where z.pk is not null and not exists (select 1 from public.szf_keys k where k.uid = z.uid and k.pk = z.pk);

create table if not exists public.szf_links (
    a          uuid not null references auth.users (id) on delete cascade,
    b          uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (a, b),
    check (a < b)
);
create index if not exists szf_links_b_idx on public.szf_links (b);

create table if not exists public.szf_hs (
    code       text primary key check (code ~ '^[A-Z2-9]{6,8}$'),
    uid        uuid not null references auth.users (id) on delete cascade,
    expires_at timestamptz not null,
    used_at    timestamptz
);
alter table public.szf_hs drop constraint if exists szf_hs_code_check;
alter table public.szf_hs add constraint szf_hs_code_check check (code ~ '^[A-Z2-9]{6,8}$');
-- 지정 악수: 이 계정만 받을 수 있다(null = 초대 링크용 열린 코드). 계정이 있는지 드러내지 않으려고 외래키는 없다(1시간 뒤 청소가 지운다).
alter table public.szf_hs add column if not exists to_uid uuid;
create index if not exists szf_hs_uid_idx on public.szf_hs (uid);
create index if not exists szf_hs_expires_idx on public.szf_hs (expires_at);

create table if not exists public.szf_mail (
    id         bigint generated always as identity primary key,
    from_uid   uuid not null references auth.users (id) on delete cascade,
    to_uid     uuid not null references auth.users (id) on delete cascade,
    from_sec   smallint not null default 1,
    kind       text not null check (kind in ('cheer', 'pod')),
    phrase     smallint not null default 0 check (phrase between 0 and 23),
    emote      smallint not null default 0 check (emote between 0 and 7),
    sent_at    timestamptz not null,
    deliver_at timestamptz not null,
    opened_at  timestamptz
);
create index if not exists szf_mail_to_idx on public.szf_mail (to_uid, deliver_at desc) where opened_at is null;
drop index if exists public.szf_mail_pair_idx;
create index if not exists szf_mail_pair_sent_idx on public.szf_mail (from_uid, to_uid, sent_at);
create index if not exists szf_mail_sent_idx on public.szf_mail (sent_at);

create table if not exists public.szf_dest (
    dest      text primary key check (dest ~ '^m(0[1-9]|[1-3][0-9]|4[0-7])$'),
    clears    int not null default 0,
    first_uid uuid references auth.users (id) on delete set null,
    first_at  timestamptz
);

create table if not exists public.szf_clears (
    uid  uuid not null references auth.users (id) on delete cascade,
    dest text not null check (dest ~ '^m(0[1-9]|[1-3][0-9]|4[0-7])$'),
    primary key (uid, dest)
);

create table if not exists public.szf_beacons (
    id         bigint generated always as identity primary key,
    dest       text not null check (dest ~ '^m(0[1-9]|[1-3][0-9]|4[0-7])$'),
    uid        uuid not null references auth.users (id) on delete cascade,
    tpl        smallint not null check (tpl between 0 and 11),
    word       smallint not null check (word between 0 and 39),
    acks       int not null default 0,
    created_at timestamptz not null default now(),
    unique (dest, uid)
);
create index if not exists szf_beacons_rank_idx on public.szf_beacons (dest, acks desc, created_at desc);

create table if not exists public.szf_acks (
    beacon_id bigint not null references public.szf_beacons (id) on delete cascade,
    uid       uuid not null references auth.users (id) on delete cascade,
    primary key (beacon_id, uid)
);

-- 표지 응답 이력: 글을 바꿔 응답이 초기화돼도 (목적지, 작성자, 응답자) 한 쌍은 감사를 한 번만 만든다.
create table if not exists public.szf_ack_hist (
    dest   text not null check (dest ~ '^m(0[1-9]|[1-3][0-9]|4[0-7])$'),
    author uuid not null references auth.users (id) on delete cascade,
    acker  uuid not null references auth.users (id) on delete cascade,
    primary key (dest, author, acker)
);
create index if not exists szf_ack_hist_acker_idx on public.szf_ack_hist (acker);

create table if not exists public.szf_thanks (
    uid           uuid primary key references auth.users (id) on delete cascade,
    pending       int not null default 0,
    day           int not null default 0,
    claimed_today int not null default 0
);

-- 세계 전선 일별 집계. 원본 기여 행은 남기지 않는다.
create table if not exists public.szf_tally (
    day    int not null,
    sec    smallint not null check (sec between 1 and 8),
    bloc   text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    pts    int not null default 0,
    people int not null default 0,
    score  numeric not null default 0,   -- 순위 가중 합(소수 6자리). szf_contrib 에서 쓰기 때 다시 계산한다
    primary key (day, sec, bloc)
);
alter table public.szf_tally add column if not exists score numeric not null default 0;

-- 칸 안의 개인별 점수. 순위 가중 합을 계산할 때만 쓰고, 날짜가 지나면(이틀 뒤) 청소가 지운다.
create table if not exists public.szf_contrib (
    day  int not null,
    sec  smallint not null check (sec between 1 and 8),
    bloc text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    uid  uuid not null references auth.users (id) on delete cascade,
    pts  smallint not null check (pts between 0 and 20),
    primary key (day, sec, bloc, uid)
);
create index if not exists szf_contrib_day_idx on public.szf_contrib (day);

-- 하루 한도 + '오늘 이미 센 것' 기억(keys). 키: d:<dest> 그 목적지 1점 · q 하루 임무 · w:<dest> 전선 승리 ·
-- l:<uid> 길 밝히기에 쓴 사람
create table if not exists public.szf_daily (
    uid         uuid not null references auth.users (id) on delete cascade,
    day         int not null,
    pts         smallint not null default 0,
    pods_sent   smallint not null default 0,
    pods_opened smallint not null default 0,
    keys        text[] not null default '{}',
    primary key (uid, day)
);
alter table public.szf_daily add column if not exists key_sets smallint not null default 0;   -- 기기 키 바꾼 횟수(하루 5)
create index if not exists szf_daily_day_idx on public.szf_daily (day);

-- 분당 쓰기 계수(가벼운 1행)
create table if not exists public.szf_rate (
    uid uuid primary key references auth.users (id) on delete cascade,
    win bigint not null,
    n   int not null
);
create index if not exists szf_rate_win_idx on public.szf_rate (win);

-- 틀린 악수 코드 시도(10분 창). 실패가 예외가 아니라 정상 반환이라 이 계수가 남는다.
create table if not exists public.szf_hs_fail (
    uid uuid primary key references auth.users (id) on delete cascade,
    win bigint not null,
    n   int not null
);

create table if not exists public.szf_season (
    season      int primary key,
    winner_bloc text check (winner_bloc in ('commons', 'league', 'assembly', 'choir')),
    closed_at   timestamptz not null
);

-- 이 시즌에 기여했다는 기억(사람·연합당 1행)
create table if not exists public.szf_season_part (
    season int not null,
    uid    uuid not null references auth.users (id) on delete cascade,
    bloc   text not null check (bloc in ('commons', 'league', 'assembly', 'choir')),
    primary key (season, uid, bloc)
);

create table if not exists public.szf_season_claims (
    season int not null,
    uid    uuid not null references auth.users (id) on delete cascade,
    pods   smallint not null,
    primary key (season, uid)
);

do $lock$
declare t text;
begin
    foreach t in array array['szf_clock', 'szf_pilots', 'szf_links', 'szf_hs', 'szf_mail', 'szf_dest', 'szf_clears',
        'szf_beacons', 'szf_acks', 'szf_ack_hist', 'szf_thanks', 'szf_tally', 'szf_contrib', 'szf_daily', 'szf_rate',
        'szf_hs_fail', 'szf_season', 'szf_season_part', 'szf_season_claims', 'szf_keys'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('revoke all on table public.%I from public, anon, authenticated', t);
    end loop;
    -- 인원 번호 시퀀스(identity)도 API 에 열려 있으면 안 된다
    for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
                and c.relname like 'szf\_%' loop
        execute format('revoke all on sequence public.%I from public, anon, authenticated', t);
    end loop;
end
$lock$;

-- ---------------------------------------------------------------------
-- 2. 작은 도우미(클라이언트는 호출하지 못한다 — 맨 아래 권한 구간)
-- ---------------------------------------------------------------------
create or replace function public.szf_now() returns timestamptz
language sql stable security definer set search_path = public, pg_temp as $$
    select coalesce((select t from public.szf_clock where id = 1), now())
$$;

-- 시계는 한 벌 — 통제 시간(한국 시간 고정). 같은 상수가 기기(70-social.js 의 CTL)에도 있고 시험이 두 파일을 읽어 견준다.
-- szf-clock: offset=32400 base=20458 week=7 season_weeks=4
create or replace function public.szf_day() returns int
language sql stable security definer set search_path = public, pg_temp as $$
    select floor((extract(epoch from public.szf_now()) + 32400) / 86400)::int
$$;

-- 날짜 번호 → 주 번호(월요일 시작, 기준 월요일 = 20458 → 0주)
create or replace function public.szf_kweek(p_day int) returns int
language sql immutable set search_path = public, pg_temp as $$
    select floor((p_day - 20458) / 7.0)::int
$$;

-- 주 번호 → 시즌 번호(4주 = 28일)
create or replace function public.szf_kseason(p_week int) returns int
language sql immutable set search_path = public, pg_temp as $$
    select floor(p_week / 4.0)::int
$$;

create or replace function public.szf_season_of(p_day int) returns int
language sql immutable set search_path = public, pg_temp as $$
    select public.szf_kseason(public.szf_kweek(p_day))
$$;

create or replace function public.szf_week() returns int
language sql stable security definer set search_path = public, pg_temp as $$
    select public.szf_kweek(public.szf_day())
$$;

-- 시즌의 첫 날(월요일) 날짜 번호
create or replace function public.szf_season_start(p_season int) returns int
language sql immutable set search_path = public, pg_temp as $$
    select 20458 + p_season * 28
$$;

-- 이 날짜가 무슨 요일인가(0 = 월요일 … 5 = 토 · 6 = 일)
create or replace function public.szf_kdow(p_day int) returns int
language sql immutable set search_path = public, pg_temp as $$
    select (((p_day - 20458) % 7) + 7) % 7
$$;

-- 연합 대기 변경을 읽을 때 풀어 준 '지금의 연합'. 조종사의 연합을 읽는 곳은 전부 여기를 지난다.
create or replace function public.szf_bloc_of(p_user uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
    select case when z.bloc_next is not null and public.szf_week() >= z.bloc_eff_week then z.bloc_next else z.bloc end
      from public.szf_pilots z where z.uid = p_user
$$;

-- 빛의 지연(초). 섹터 차이 0 1 2 3 4 5+ → 10초 · 2분 · 10분 · 30분 · 2시간 · 6시간. 범위 밖·null 은 섹터 1~8 로 자른다.
create or replace function public.szf_lag_seconds(sec_a int, sec_b int) returns int
language sql immutable set search_path = public, pg_temp as $$
    select case least(abs(greatest(1, least(8, coalesce(sec_a, 1))) - greatest(1, least(8, coalesce(sec_b, 1)))), 5)
        when 0 then 10 when 1 then 120 when 2 then 600 when 3 then 1800 when 4 then 7200 else 21600 end
$$;

-- 목적지 → 섹터. 모양이 틀리면 null. (섹터 1~8 = m01-06 · 07-11 · 12-17 · 18-22 · 23-29 · 30-34 · 35-40 · 41-47)
create or replace function public.szf_dest_sec(p_dest text) returns int
language sql immutable set search_path = public, pg_temp as $$
    select case when p_dest ~ '^m(0[1-9]|[1-3][0-9]|4[0-7])$' then
        case when substr(p_dest, 2)::int <= 6 then 1 when substr(p_dest, 2)::int <= 11 then 2
             when substr(p_dest, 2)::int <= 17 then 3 when substr(p_dest, 2)::int <= 22 then 4
             when substr(p_dest, 2)::int <= 29 then 5 when substr(p_dest, 2)::int <= 34 then 6
             when substr(p_dest, 2)::int <= 40 then 7 else 8 end
    end
$$;

-- 서로 차단한 사이(어느 쪽이 걸었든). friendships 가 없으면 빈 배열.
create or replace function public.szf_blocks_of(p_user uuid) returns uuid[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r uuid[];
begin
    if p_user is null or to_regclass('public.friendships') is null then return '{}'::uuid[]; end if;
    execute 'select coalesce(array_agg(case when user_a = $1 then user_b else user_a end), ''{}''::uuid[])
               from public.friendships where status = ''blocked'' and (user_a = $1 or user_b = $1)' into r using p_user;
    return r;
end
$$;

-- 내가 차단한 사람만(방향). blocked_by 가 null 이면 '내가 건 것'으로 보지 않는다.
create or replace function public.szf_blocked_by_me(p_user uuid) returns uuid[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r uuid[];
begin
    if p_user is null or to_regclass('public.friendships') is null then return '{}'::uuid[]; end if;
    execute 'select coalesce(array_agg(case when user_a = $1 then user_b else user_a end), ''{}''::uuid[])
               from public.friendships where status = ''blocked'' and blocked_by = $1 and (user_a = $1 or user_b = $1)'
        into r using p_user;
    return r;
end
$$;

-- 정지(banned_at)된 계정만 골라 준다. 칸이 없으면 빈 배열.
create or replace function public.szf_banned_of(p_uids uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r uuid[];
begin
    if p_uids is null or cardinality(p_uids) = 0 then return '{}'::uuid[]; end if;
    if not exists (select 1 from pg_attribute
                    where attrelid = to_regclass('public.profiles') and attname = 'banned_at' and not attisdropped) then
        return '{}'::uuid[];
    end if;
    execute 'select coalesce(array_agg(id), ''{}''::uuid[]) from public.profiles where id = any($1) and banned_at is not null'
        into r using p_uids;
    return r;
end
$$;

create or replace function public.szf_suspended(p_user uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r boolean;
begin
    if p_user is null or to_regprocedure('public.is_mp_suspended(uuid)') is null then return false; end if;
    execute 'select public.is_mp_suspended($1)' into r using p_user;
    return coalesce(r, false);
end
$$;

-- 내 링크 상대 id 들(차단·정지 가리기 전).
create or replace function public.szf_partners(p_user uuid) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$
    select array(select l.b from public.szf_links l where l.a = p_user
                 union all select l.a from public.szf_links l where l.b = p_user)
$$;

-- 눈에 보이는 링크 수(한도 60 의 기준). 차단·정지된 상대와 프로필이 없는 상대는 세지 않는다.
create or replace function public.szf_link_count(p_user uuid) returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare ids uuid[] := public.szf_partners(p_user); bad uuid[]; n int;
begin
    if cardinality(ids) = 0 then return 0; end if;
    bad := public.szf_blocks_of(p_user) || public.szf_banned_of(ids);
    select count(*)::int into n from unnest(ids) u join public.profiles p on p.id = u where not (u = any(bad));
    return n;
end
$$;

-- 차단·정지된 상대와의 링크 행을 지운다(차단 트리거가 없는 DB 의 안전망 + 정지 계정 청소).
create or replace function public.szf_link_sweep(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare ids uuid[] := public.szf_partners(p_user); bad uuid[];
begin
    if cardinality(ids) = 0 then return; end if;
    bad := public.szf_blocks_of(p_user) || public.szf_banned_of(ids);
    if cardinality(bad) > 0 then
        delete from public.szf_links where (a = p_user and b = any(bad)) or (b = p_user and a = any(bad));
    end if;
end
$$;

-- 프로필이 없는 계정(가입 도중)은 이름이 없어 링크·우편에서 유령이 된다 — 사람이 보이는 쓰기는 거절한다.
create or replace function public.szf_need_profile(p_user uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
    if not exists (select 1 from public.profiles p where p.id = p_user) then raise exception 'szf:no_profile'; end if;
end
$$;

-- 차단하는 순간 링크와 아직 안 연 우편을 끊는다. friendships 의 트리거로 걸린다(표가 있을 때만 — 아래).
-- 표를 정리하다 실패해도 차단 자체를 막지 않는다.
create or replace function public.szf_on_block() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
    if new.status = 'blocked' then
        begin
            delete from public.szf_links where a = least(new.user_a, new.user_b) and b = greatest(new.user_a, new.user_b);
            delete from public.szf_mail where opened_at is null
                and ((from_uid = new.user_a and to_uid = new.user_b) or (from_uid = new.user_b and to_uid = new.user_a));
        exception when others then
            null;
        end;
    end if;
    return new;
end
$$;

-- 한 계정의 기기 키 — 가장 최근에 '올린' 것부터 최대 4개. 없으면 빈 배열.
-- 순서는 set_at(새 키를 올린 순간)으로만 정한다. seen_at(다시 쓴 순간)을 따르면 남이 이름 조회를 반복해 이 사람이 어느 기기로 언제 접속했는지 읽을 수 있다.
create or replace function public.szf_pks_of(p_user uuid) returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
    select coalesce(array(select k.pk from public.szf_keys k where k.uid = p_user order by k.set_at desc, k.pk limit 4), '{}'::text[])
$$;

create or replace function public.szf_pilot_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
    select jsonb_build_object('uid', z.uid, 'bloc', public.szf_bloc_of(z.uid), 'bloc_changed_season', z.bloc_changed_season,
                              'next', case when z.bloc_next is not null and public.szf_week() < z.bloc_eff_week then z.bloc_next end,
                              'eff_week', case when z.bloc_next is not null and public.szf_week() < z.bloc_eff_week then z.bloc_eff_week end,
                              'pilot', z.pilot, 'sec', z.sec, 'stars', z.stars, 'relays', to_jsonb(z.relays))
      from public.szf_pilots z where z.uid = p_user
$$;

-- 오늘의 개인 행을 만들고 잠근다(같은 사람의 동시 호출을 줄 세운다).
create or replace function public.szf_daily_lock(p_user uuid, p_day int) returns public.szf_daily
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare r public.szf_daily;
begin
    insert into public.szf_daily (uid, day) values (p_user, p_day) on conflict do nothing;
    select * into r from public.szf_daily where uid = p_user and day = p_day for update;
    return r;
end
$$;

-- 기회 청소(pg_cron 없이): 쓰기 호출 일부에서 돈다. 한 번에 최대 2000행씩.
create or replace function public.szf_housekeep() returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare t timestamptz := public.szf_now(); d int := public.szf_day();
begin
    delete from public.szf_hs where code in (select code from public.szf_hs where expires_at < t - interval '1 hour' limit 2000);
    delete from public.szf_mail where id in (select id from public.szf_mail where sent_at < t - interval '14 days' limit 2000);
    delete from public.szf_daily where (uid, day) in (select uid, day from public.szf_daily where day < d - 60 limit 2000);
    -- 쓰기 호출은 guard 에서 자기 한도 행을 쥔 채 이 청소를 부른다. 남이 쥔 낡은 행을 기다리면 서로 기다리는 교착이 난다 → 잠긴 행은 건너뛴다(다음 청소가 지운다).
    delete from public.szf_rate where uid in (select r.uid from public.szf_rate r
        where r.win < floor(extract(epoch from t) / 60)::bigint - 120 limit 2000 for update skip locked);
    delete from public.szf_tally where day < d - 180;
    delete from public.szf_contrib where day < d - 2;
    delete from public.szf_hs_fail where win < floor(extract(epoch from t) / 600)::bigint - 6;
    -- 수령은 직전 시즌만 가능하니 그보다 옛 시즌의 참가·수령 기억은 지운다
    delete from public.szf_season_part where (season, uid, bloc) in
        (select season, uid, bloc from public.szf_season_part where season < public.szf_season_of(d) - 2 limit 2000);
    delete from public.szf_season_claims where (season, uid) in
        (select season, uid from public.szf_season_claims where season < public.szf_season_of(d) - 2 limit 2000);
end
$$;

-- 모든 쓰기 RPC 의 첫 줄: 로그인 · 정지 · 분당 30회 · 기회 청소. 돌려주는 값 = 내 id.
create or replace function public.szf_guard() returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); w bigint; c int; hk real;
begin
    if me is null then raise exception 'szf:login'; end if;
    if cardinality(public.szf_banned_of(array[me])) > 0 then raise exception 'szf:forbidden'; end if;
    w := floor(extract(epoch from public.szf_now()) / 60)::bigint;
    insert into public.szf_rate as r (uid, win, n) values (me, w, 1)
        on conflict (uid) do update set win = excluded.win, n = case when r.win = excluded.win then r.n + 1 else 1 end
        returning r.n into c;
    if c > 30 then raise exception 'szf:rate'; end if;
    select k.hk_rate into hk from public.szf_clock k where k.id = 1;
    if random() < coalesce(hk, 0.02) then perform public.szf_housekeep(); end if;
    return me;
end
$$;

-- [d0, d1] 날짜 범위에서 연합별로 '그 칸(날짜×섹터)을 가진' 횟수. 점수 = szf_tally.score(순위 가중 합), 동점이면 주인 없음.
create or replace function public.szf_cells_held(p_d0 int, p_d1 int)
returns table (o_bloc text, o_cells int)
language sql stable security definer set search_path = public, pg_temp as $$
    with t as (
        select tt.day, tt.sec, tt.bloc, tt.score as sc
          from public.szf_tally tt where tt.day between p_d0 and p_d1 and tt.pts > 0),
    r as (select t.*, rank() over (partition by t.day, t.sec order by t.sc desc) as rk from t),
    o as (select r.*, count(*) filter (where r.rk = 1) over (partition by r.day, r.sec) as n_top from r)
    select b.bloc, count(o.bloc)::int
      from (values ('commons'), ('league'), ('assembly'), ('choir')) as b (bloc)
      left join o on o.bloc = b.bloc and o.rk = 1 and o.n_top = 1
     group by b.bloc
$$;

-- 칸 하나의 집계를 개인별 값에서 다시 만든다. 점수 = Σ (많이 낸 순 k번째 사람의 점수 ÷ √k). 호출 전에 그 칸의 tally 행을 잠글 것.
create or replace function public.szf_tally_refresh(p_day int, p_sec int, p_bloc text) returns void
language sql volatile security definer set search_path = public, pg_temp as $$
    insert into public.szf_tally as t (day, sec, bloc, pts, people, score)
    select p_day, p_sec::smallint, p_bloc, coalesce(sum(c.pts), 0)::int, count(*)::int,
           coalesce(round(sum(c.pts::numeric / sqrt(c.rn::numeric)), 6), 0)
      from (select x.pts, row_number() over (order by x.pts desc, x.uid) as rn
              from public.szf_contrib x where x.day = p_day and x.sec = p_sec and x.bloc = p_bloc) c
    on conflict (day, sec, bloc) do update set pts = excluded.pts, people = excluded.people, score = excluded.score
$$;

-- 시즌 마감(지연 마감): 끝난 시즌에 한해 한 번만 쓴다. 동시 호출은 on conflict 로 정리.
create or replace function public.szf_season_close(p_season int) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare w text;
begin
    if p_season is null or p_season < 0 or p_season >= public.szf_season_of(public.szf_day()) then return; end if;
    if exists (select 1 from public.szf_season where season = p_season) then return; end if;
    with h as (select o_bloc, o_cells, rank() over (order by o_cells desc) as rk
                 from public.szf_cells_held(public.szf_season_start(p_season), public.szf_season_start(p_season) + 27))
    select min(o_bloc) into w from h where rk = 1 and o_cells > 0 having count(*) = 1;
    insert into public.szf_season (season, winner_bloc, closed_at) values (p_season, w, public.szf_now())
        on conflict (season) do nothing;
end
$$;

-- ---------------------------------------------------------------------
-- 3. RPC (클라이언트가 부르는 것). 실패 = raise exception 'szf:<코드>'
-- ---------------------------------------------------------------------
create or replace function public.szf_ping() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
    -- now_ms = 한도·날짜가 쓰는 같은 시계(szf_now)의 지금 — 기기가 시계 오차를 어림하는 데 쓴다. susp = 내가 멀티 정지 중인가(손님은 false).
    return jsonb_build_object('v', 1, 'uid', auth.uid(), 'day', public.szf_day(), 'week', public.szf_week(),
                              'season', public.szf_season_of(public.szf_day()),
                              'now_ms', floor(extract(epoch from public.szf_now()) * 1000)::bigint,
                              'susp', public.szf_suspended(auth.uid()));
end
$$;

create or replace function public.szf_me_sync(pilot int, sec int, stars int, relays text[] default '{}')
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid;
    v_pilot int := greatest(0, least(63, coalesce(pilot, 0)));
    v_sec int := greatest(1, least(8, coalesce(sec, 1)));
    v_stars int := greatest(0, least(141, coalesce(stars, 0)));
    v_in text[] := coalesce(relays, '{}');
    v_relays text[];
begin
    me := public.szf_guard();
    if cardinality(v_in) > 64 then raise exception 'szf:bad_arg'; end if;   -- 목적지는 47곳뿐 — 큰 배열은 CPU 만 먹는다
    v_relays := coalesce((select array_agg(x.d order by x.d)
                            from (select distinct u as d from unnest(v_in) u where public.szf_dest_sec(u) is not null) x), '{}');
    insert into public.szf_pilots as p (uid, pilot, sec, stars, relays)
        values (me, v_pilot, v_sec, v_stars, v_relays)
        on conflict (uid) do update set pilot = excluded.pilot, sec = greatest(p.sec, excluded.sec),
            stars = excluded.stars, relays = excluded.relays;
    return public.szf_pilot_json(me);
end
$$;

-- 연합 서약. 첫 서약 = 언제든(기기에서 고른 것을 올리는 일). 첫 변경 = 무료·바로(토·일이면 다음 월요일부터).
-- 그 뒤 변경 = 시즌당 1회, 다음 월요일부터. 이미 낸 점수는 낼 때의 연합에 남는다(contrib·tally·season_part 가 연합을 적는다).
-- 돌려주는 값: {ok:true, bloc(지금), next, eff_week, changed, bloc_changed_season, …} | {ok:false, error:'bloc_locked', locked:true, unlock_week}
create or replace function public.szf_pledge(bloc text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid; v_bloc text := bloc; d int; wk int; cur int; cb text; cs int; cn text; ce int; v_changed boolean := false;
begin
    me := public.szf_guard();
    if v_bloc is null or v_bloc not in ('commons', 'league', 'assembly', 'choir') then raise exception 'szf:bad_arg'; end if;
    d := public.szf_day(); wk := public.szf_kweek(d); cur := public.szf_kseason(wk);
    insert into public.szf_pilots (uid) values (me) on conflict do nothing;
    select z.bloc, z.bloc_changed_season, z.bloc_next, z.bloc_eff_week into cb, cs, cn, ce
      from public.szf_pilots z where z.uid = me for update;
    if cn is not null and wk >= ce then          -- 대기 변경이 이미 효력을 얻었다 — 확정해 둔다
        update public.szf_pilots set bloc = cn, bloc_next = null, bloc_eff_week = null where uid = me;
        cb := cn; cn := null; ce := null;
    end if;
    if cb is null then
        update public.szf_pilots set bloc = v_bloc where uid = me;
    elsif cn is not null and v_bloc = cn then
        null;                                    -- 이미 예약한 변경 그대로
    elsif v_bloc = cb then
        if cn is not null then                   -- 지금 연합으로 돌아오면 예약만 취소(쓴 변경 기회는 돌려주지 않는다)
            update public.szf_pilots set bloc_next = null, bloc_eff_week = null where uid = me;
        end if;
    elsif cs = cur then
        return jsonb_build_object('ok', false, 'error', 'bloc_locked', 'locked', true, 'unlock_week', (cur + 1) * 4);
    else
        v_changed := true;
        if cs is null and public.szf_kdow(d) < 5 then       -- 첫 변경 = 무료·바로(주중)
            update public.szf_pilots set bloc = v_bloc, bloc_next = null, bloc_eff_week = null, bloc_changed_season = cur where uid = me;
        else                                                -- 그 밖에는 다음 월요일부터
            update public.szf_pilots set bloc_next = v_bloc, bloc_eff_week = wk + 1, bloc_changed_season = cur where uid = me;
        end if;
    end if;
    return public.szf_pilot_json(me) || jsonb_build_object('ok', true, 'changed', v_changed);
end
$$;

-- 정거장 방송 서명용 기기 공개키 등록. 기기마다 키가 하나 — 한 계정에 최대 4개(가장 오래 안 쓴 것부터 밀려난다).
--   · 이미 내 키면 seen_at 만 올리고 통과(하루 한도에 세지 않는다)  · 다른 계정이 가진 키면 szf:key_taken(방송을 남에게 넘겨 쓰는 것을 막는다)
--   · 새 키는 하루 5개까지(szf:key_limit). 같은 계정의 동시 호출은 szf_pilots 행 잠금으로 줄을 세운다 — 서로 다른 두 키를 한꺼번에 올려도 둘 다 통과한다.
--   · 남과 같은 키를 동시에 올리면 유일 인덱스가 한쪽만 통과시키고 진 쪽은 날 유일 위반을 szf:key_taken 으로 바꿔 돌려준다.
-- 돌려주는 값: {ok:true, n:<내 키 개수>}
create or replace function public.szf_key_set(p_pk text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid; d public.szf_daily; v_owner uuid; v_mine text; v_now timestamptz; v_seen timestamptz; v_n int; v_cur text; v_pkat timestamptz;
begin
    me := public.szf_guard();
    if p_pk is null or p_pk !~ '^[A-Za-z0-9_-]{86}[AEIMQUYcgkosw048]=?$' then raise exception 'szf:key_bad'; end if;
    insert into public.szf_pilots (uid) values (me) on conflict do nothing;
    perform 1 from public.szf_pilots z where z.uid = me for update;          -- 같은 계정의 호출을 줄 세운다
    v_now := public.szf_now();
    -- 내 키 중 '앞 87자'가 같은 것이 있으면 같은 키다(끝 패딩 한 글자만 다른 표기)
    select k.pk into v_mine from public.szf_keys k where k.uid = me and left(k.pk, 87) = left(p_pk, 87);
    if v_mine is null then
        select k.uid into v_owner from public.szf_keys k where left(k.pk, 87) = left(p_pk, 87) and k.uid <> me limit 1;
        if v_owner is not null then raise exception 'szf:key_taken'; end if;
        d := public.szf_daily_lock(me, public.szf_day());
        if d.key_sets >= 5 then raise exception 'szf:key_limit'; end if;
        update public.szf_daily set key_sets = key_sets + 1 where uid = me and day = d.day;
        v_seen := greatest(v_now, coalesce((select max(k.seen_at) from public.szf_keys k where k.uid = me), '-infinity'::timestamptz) + interval '1 microsecond');
        begin
            insert into public.szf_keys (uid, pk, set_at, seen_at) values (me, p_pk, v_seen, v_seen);
        exception when unique_violation then
            raise exception 'szf:key_taken';
        end;
        -- 최대 4개: 가장 오래 안 쓴 것부터 지운다
        delete from public.szf_keys k where k.uid = me and k.pk in
            (select x.pk from public.szf_keys x where x.uid = me order by x.seen_at desc, x.pk offset 4);
    else
        v_seen := greatest(v_now, coalesce((select max(k.seen_at) from public.szf_keys k where k.uid = me), '-infinity'::timestamptz) + interval '1 microsecond');
        update public.szf_keys set seen_at = v_seen where uid = me and pk = v_mine;
    end if;
    -- szf_pilots.pk 는 공개 순서의 맨 앞(가장 최근에 올린 키)을 따라간다 — 다시 쓴 것으로는 움직이지 않는다
    select k.pk, k.set_at into v_cur, v_pkat from public.szf_keys k where k.uid = me order by k.set_at desc, k.pk limit 1;
    update public.szf_pilots set pk = v_cur, pk_at = v_pkat where uid = me;
    select count(*)::int into v_n from public.szf_keys k where k.uid = me;
    return jsonb_build_object('ok', true, 'n', v_n);
end
$$;

create or replace function public.szf_names(uids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare ids uuid[]; ban uuid[]; blk uuid[];
begin
    if auth.uid() is null then raise exception 'szf:login'; end if;
    -- 앞에서 64개만 보고, 순서를 지킨 채 중복을 걷어 앞의 32개
    ids := array(select x.u from (select t.u, min(t.ord) as o from unnest((coalesce(uids, '{}'::uuid[]))[1:64]) with ordinality as t (u, ord)
                                   where t.u is not null group by t.u) x order by x.o limit 32);
    ban := public.szf_banned_of(ids);
    blk := public.szf_blocks_of(auth.uid());                 -- 서로 차단한 사이는 이름 조회에서도 사라진다(정거장에서 서로 손님으로 보인다)
    return coalesce((select jsonb_agg(jsonb_build_object('uid', p.id, 'nickname', p.nickname, 'bloc', public.szf_bloc_of(p.id),
                                                         'pilot', coalesce(z.pilot, 0), 'stars', coalesce(z.stars, 0), 'pk', kk.a[1], 'pks', to_jsonb(kk.a)) order by p.id)
                       from public.profiles p left join public.szf_pilots z on z.uid = p.id
                       cross join lateral (select public.szf_pks_of(p.id) as a) kk
                      where p.id = any(ids) and not (p.id = any(ban)) and not (p.id = any(blk))), '[]'::jsonb);
end
$$;

-- p_to 가 있으면 그 계정만 받을 수 있는 지정 악수(정거장에서 사람을 눌러 건넬 때). 없으면 초대 링크용 열린 코드.
-- 코드 하나는 (나, 대상)마다 따로 — 지정 악수를 건네도 메신저로 보낸 열린 코드는 무효가 되지 않는다. 지정 코드는 한 사람이 동시에 20개까지.
drop function if exists public.szf_hs_offer();
create or replace function public.szf_hs_offer(p_to uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
    me uuid; v_alpha constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; v_code text; v_bytes bytea; i int; tries int := 0;
    v_exp timestamptz;
begin
    me := public.szf_guard();
    if public.szf_suspended(me) then raise exception 'szf:suspended'; end if;
    perform public.szf_need_profile(me);
    perform public.szf_link_sweep(me);
    if p_to is not null then
        if p_to = me then raise exception 'szf:hs_self'; end if;
        if p_to = any(public.szf_blocked_by_me(me)) then raise exception 'szf:blocked'; end if;
        -- 나를 차단했거나 정지됐거나 없는 계정이어도 똑같이 코드를 내준다 — 받는 쪽에서 틀린 코드처럼 거절될 뿐이다(존재·차단이 새지 않는다)
    end if;
    if public.szf_link_count(me) >= 60 then raise exception 'szf:link_full'; end if;
    v_exp := public.szf_now() + interval '10 minutes';
    delete from public.szf_hs where uid = me and used_at is null and to_uid is not distinct from p_to;
    loop
        tries := tries + 1;
        v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
        v_code := '';
        for i in 0..7 loop
            v_code := v_code || substr(v_alpha, 1 + (get_byte(v_bytes, i) % 31), 1);
        end loop;
        delete from public.szf_hs where code = v_code and (expires_at <= public.szf_now() or used_at is not null);
        begin
            insert into public.szf_hs (code, uid, expires_at, to_uid) values (v_code, me, v_exp, p_to);
            exit;
        exception when unique_violation then
            if tries >= 12 then raise exception 'szf:rate'; end if;
        end;
    end loop;
    if p_to is not null then
        delete from public.szf_hs where code in (select h.code from public.szf_hs h
            where h.uid = me and h.to_uid is not null and h.used_at is null order by h.expires_at desc, h.code offset 20);
    end if;
    return jsonb_build_object('code', v_code, 'expires_at', v_exp);
end
$$;

create or replace function public.szf_hs_accept(code text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid; v_code text := upper(btrim(coalesce(code, ''))); v_other uuid; v_to uuid; v_nick text;
    v_a uuid; v_b uuid; w bigint; fw bigint; fn int;
begin
    me := public.szf_guard();
    if public.szf_suspended(me) then raise exception 'szf:suspended'; end if;
    perform public.szf_need_profile(me);
    -- 틀린 코드 시도는 10분에 20번까지(계정당). 예외로 끝나면 계수가 되돌아가므로 틀림은 정상 반환으로 돌려준다.
    w := floor(extract(epoch from public.szf_now()) / 600)::bigint;
    select f.win, f.n into fw, fn from public.szf_hs_fail f where f.uid = me for update;
    if fw is not distinct from w and fn >= 20 then raise exception 'szf:rate'; end if;
    if v_code !~ '^[A-Z2-9]{8}$' then v_other := null;
    else
        select h.uid, h.to_uid into v_other, v_to from public.szf_hs h
         where h.code = v_code and h.used_at is null and h.expires_at > public.szf_now() for update;
    end if;
    if v_other is not null and v_other <> me and v_to is not null and v_to <> me then
        v_other := null;                                    -- 다른 사람에게 지정된 코드는 틀린 코드와 똑같이(시도 횟수에도 센다)
    end if;
    if v_other is not null and v_other <> me
       and (cardinality(public.szf_banned_of(array[v_other])) > 0 or v_other = any(public.szf_blocks_of(me)))
       and not (v_other = any(public.szf_blocked_by_me(me))) then
        v_other := null;                                    -- 정지됐거나 나를 차단한 사람의 코드는 없는 코드처럼
    end if;
    if v_other is null then
        insert into public.szf_hs_fail as f (uid, win, n) values (me, w, 1)
            on conflict (uid) do update set win = excluded.win, n = case when f.win = excluded.win then f.n + 1 else 1 end;
        return jsonb_build_object('ok', false, 'error', 'hs_bad');
    end if;
    if v_other = me then raise exception 'szf:hs_self'; end if;
    if v_other = any(public.szf_blocked_by_me(me)) then raise exception 'szf:blocked'; end if;
    v_a := least(me, v_other); v_b := greatest(me, v_other);
    -- 두 사람의 링크 수를 세기 전에 줄을 세운다(동시에 서로 다른 사람과 맺어 60 을 넘기는 것을 막는다). 순서를 고정해 교착을 피한다.
    perform pg_advisory_xact_lock(hashtextextended(v_a::text, 7));
    perform pg_advisory_xact_lock(hashtextextended(v_b::text, 7));
    if not exists (select 1 from public.szf_links l where l.a = v_a and l.b = v_b) then
        perform public.szf_link_sweep(me);
        perform public.szf_link_sweep(v_other);
        if public.szf_link_count(me) >= 60 or public.szf_link_count(v_other) >= 60 then raise exception 'szf:link_full'; end if;
        insert into public.szf_links (a, b) values (v_a, v_b) on conflict do nothing;
    end if;
    update public.szf_hs set used_at = public.szf_now() where code = v_code;
    select p.nickname into v_nick from public.profiles p where p.id = v_other;
    return jsonb_build_object('ok', true, 'uid', v_other, 'nickname', v_nick);
end
$$;

-- 악수 미리 보기: 링크를 만들기 전에 '누가 부른 코드인가'를 보여 준다. 코드를 쓰지도(used_at) 링크를 만들지도 않는다.
-- szf_hs_accept 와 판단이 같다 — 같은 틀린 코드 계수(szf_hs_fail, 계정당 10분 20번)를 공유해서 미리 보기로 추측 기회가 늘지 않는다
-- (그래서 쓰기 호출이고 szf_guard 를 지난다: 로그인·정지·분당 30회). 맞는 코드는 세지 않는다.
-- 틀림·만료·이미 씀·남에게 지정된 코드·정지됐거나 나를 차단한 사람의 코드는 전부 똑같이 {ok:false, error:'hs_bad', reason:'bad'} — 만료와 틀림을 가르면
-- 한때 있었던 코드가 새므로 accept 와 같이 가르지 않는다. 내가 차단한 사람의 코드는 accept 처럼 szf:blocked, 정지·프로필 없음·계수 초과도 accept 와 같은 예외.
-- 링크 수 60 한도는 보지 않는다(미리 보기일 뿐 — accept 가 막는다).
-- 돌려주는 값: {ok:true, uid, nickname, bloc, pilot, mine, linked} | {ok:false, error:'hs_bad', reason:'bad'}
create or replace function public.szf_hs_peek(code text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid; v_code text := upper(btrim(coalesce(code, ''))); v_other uuid; v_to uuid; w bigint; fw bigint; fn int;
    v_nick text; v_pilot int;
begin
    me := public.szf_guard();
    if public.szf_suspended(me) then raise exception 'szf:suspended'; end if;
    perform public.szf_need_profile(me);
    w := floor(extract(epoch from public.szf_now()) / 600)::bigint;
    select f.win, f.n into fw, fn from public.szf_hs_fail f where f.uid = me for update;
    if fw is not distinct from w and fn >= 20 then raise exception 'szf:rate'; end if;
    if v_code !~ '^[A-Z2-9]{8}$' then v_other := null;
    else
        select h.uid, h.to_uid into v_other, v_to from public.szf_hs h
         where h.code = v_code and h.used_at is null and h.expires_at > public.szf_now();
    end if;
    if v_other is not null and v_other <> me and v_to is not null and v_to <> me then
        v_other := null;                                    -- 남에게 지정된 코드
    end if;
    if v_other is not null and v_other <> me
       and (cardinality(public.szf_banned_of(array[v_other])) > 0 or v_other = any(public.szf_blocks_of(me)))
       and not (v_other = any(public.szf_blocked_by_me(me))) then
        v_other := null;                                    -- 정지됐거나 나를 차단한 사람
    end if;
    if v_other is null then
        insert into public.szf_hs_fail as f (uid, win, n) values (me, w, 1)
            on conflict (uid) do update set win = excluded.win, n = case when f.win = excluded.win then f.n + 1 else 1 end;
        return jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad');
    end if;
    if v_other <> me and v_other = any(public.szf_blocked_by_me(me)) then raise exception 'szf:blocked'; end if;
    select p.nickname into v_nick from public.profiles p where p.id = v_other;
    select z.pilot into v_pilot from public.szf_pilots z where z.uid = v_other;
    return jsonb_build_object('ok', true, 'uid', v_other, 'nickname', v_nick, 'bloc', public.szf_bloc_of(v_other),
        'pilot', coalesce(v_pilot, 0), 'mine', v_other = me,
        'linked', exists (select 1 from public.szf_links l where l.a = least(me, v_other) and l.b = greatest(me, v_other)));
end
$$;

create or replace function public.szf_links() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); ids uuid[]; ban uuid[]; blk uuid[];
begin
    if me is null then raise exception 'szf:login'; end if;
    ids := array(select l.b from public.szf_links l where l.a = me union all select l.a from public.szf_links l where l.b = me);
    ban := public.szf_banned_of(ids);
    blk := public.szf_blocks_of(me);
    return coalesce((select jsonb_agg(jsonb_build_object('uid', p.id, 'nickname', p.nickname, 'bloc', public.szf_bloc_of(p.id),
                                'pilot', coalesce(z.pilot, 0), 'stars', coalesce(z.stars, 0), 'sec', coalesce(z.sec, 1),
                                'relays', to_jsonb(coalesce(z.relays, '{}'::text[])), 'pk', kk.a[1], 'pks', to_jsonb(kk.a)) order by p.nickname, p.id)
                       from unnest(ids) u
                       join public.profiles p on p.id = u
                       left join public.szf_pilots z on z.uid = u
                       cross join lateral (select public.szf_pks_of(p.id) as a) kk
                      where not (u = any(blk)) and not (u = any(ban))), '[]'::jsonb);
end
$$;

create or replace function public.szf_unlink(uid uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare me uuid; v_uid uuid := uid;
begin
    me := public.szf_guard();
    if v_uid is not null then
        delete from public.szf_links where a = least(me, v_uid) and b = greatest(me, v_uid);
    end if;
    return jsonb_build_object('ok', true);
end
$$;

create or replace function public.szf_mail_send("to" uuid, kind text, phrase int default 0, emote int default 0)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid; v_to uuid := "to"; v_kind text := kind; v_phrase int := coalesce(phrase, 0); v_emote int := coalesce(emote, 0);
    v_now timestamptz; v_sec_me int; v_sec_to int; d public.szf_daily; v_deliver timestamptz; v_id bigint; v_drop boolean;
begin
    me := public.szf_guard();
    perform public.szf_need_profile(me);
    if v_kind is null or v_kind not in ('cheer', 'pod') or v_phrase not between 0 and 23 or v_emote not between 0 and 7 then
        raise exception 'szf:bad_arg';
    end if;
    if v_kind = 'pod' then v_phrase := 0; v_emote := 0; end if;
    if v_to is null or v_to = me then raise exception 'szf:not_linked'; end if;
    if v_to = any(public.szf_blocked_by_me(me)) then raise exception 'szf:blocked'; end if;
    if v_to = any(public.szf_blocks_of(me)) or cardinality(public.szf_banned_of(array[v_to])) > 0 then raise exception 'szf:not_linked'; end if;
    if not exists (select 1 from public.szf_links l where l.a = least(me, v_to) and l.b = greatest(me, v_to)) then
        raise exception 'szf:not_linked';
    end if;
    v_now := public.szf_now();
    -- 쌍당 하루 10통. 받는 사람이 열었는지와 무관하다(열고 안 열고가 보낸 사람에게 새면 접속을 읽는 도구가 된다).
    if (select count(*) from public.szf_mail m where m.from_uid = me and m.to_uid = v_to
                and m.sent_at > v_now - interval '24 hours') >= 10 then
        raise exception 'szf:mail_full';
    end if;
    -- 받는 사람의 안 연 우편이 200통이면 더는 쌓지 않는다. 보낸 사람에게는 똑같이 성공으로 보이고(열린 것으로 저장해 사라진다),
    -- 한도에 걸렸다는 사실이 새지 않는다.
    v_drop := (select count(*) from public.szf_mail m where m.to_uid = v_to and m.opened_at is null
                    and m.sent_at > v_now - interval '14 days') >= 200;
    if v_kind = 'pod' then
        d := public.szf_daily_lock(me, public.szf_day());
        if d.pods_sent >= 3 then raise exception 'szf:pod_limit'; end if;
        update public.szf_daily set pods_sent = pods_sent + 1 where uid = me and day = d.day;
    end if;
    select coalesce(max(z.sec) filter (where z.uid = me), 1), coalesce(max(z.sec) filter (where z.uid = v_to), 1)
      into v_sec_me, v_sec_to from public.szf_pilots z where z.uid in (me, v_to);
    v_deliver := v_now + make_interval(secs => public.szf_lag_seconds(v_sec_me, v_sec_to));
    insert into public.szf_mail (from_uid, to_uid, from_sec, kind, phrase, emote, sent_at, deliver_at, opened_at)
        values (me, v_to, v_sec_me, v_kind, v_phrase, v_emote, v_now, v_deliver, case when v_drop then v_now end)
        returning id into v_id;
    return jsonb_build_object('id', v_id, 'deliver_at', v_deliver);
end
$$;

create or replace function public.szf_mail_box() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); v_now timestamptz := public.szf_now(); lk uuid[]; excl uuid[]; arrived jsonb; transit jsonb; v_thanks int; v_left int;
begin
    if me is null then raise exception 'szf:login'; end if;
    -- 링크가 끊긴 사람의 우편은 이미 날아오던 것도 안 보인다. 차단·정지된 사람은 보낸 사람 전원(안 연 우편의 보낸 사람은 많아야 수십 명)에서 가려 낸다.
    lk := public.szf_partners(me);
    excl := public.szf_blocks_of(me) || public.szf_banned_of(array(
        select distinct m.from_uid from public.szf_mail m
         where m.to_uid = me and m.opened_at is null and m.sent_at > v_now - interval '14 days'));
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'uid', x.from_uid, 'nickname', p.nickname,
                'bloc', public.szf_bloc_of(x.from_uid), 'pilot', coalesce(z.pilot, 0), 'phrase', x.phrase, 'emote', x.emote,
                'sent_at', x.sent_at, 'deliver_at', x.deliver_at) order by x.deliver_at desc, x.id desc), '[]'::jsonb)
      into arrived
      from (select m.* from public.szf_mail m
             where m.to_uid = me and m.opened_at is null and m.deliver_at <= v_now and m.sent_at > v_now - interval '14 days'
               and m.from_uid = any(lk) and not (m.from_uid = any(excl))
             order by m.deliver_at desc, m.id desc limit 50) x
      join public.profiles p on p.id = x.from_uid
      left join public.szf_pilots z on z.uid = x.from_uid;
    select coalesce(jsonb_agg(jsonb_build_object('sent_at', x.sent_at, 'deliver_at', x.deliver_at, 'sec', x.from_sec)
                              order by x.deliver_at, x.id), '[]'::jsonb)
      into transit
      from (select m.* from public.szf_mail m
             where m.to_uid = me and m.opened_at is null and m.deliver_at > v_now and m.sent_at > v_now - interval '14 days'
               and m.from_uid = any(lk) and not (m.from_uid = any(excl))
             order by m.deliver_at, m.id limit 50) x
      join public.profiles p on p.id = x.from_uid;
    -- 대기 중인 감사(칩용). thanks = 쌓인 수, thanks_left = 오늘 더 받을 수 있는 수(하루 10 − 오늘 받은 수 — 날짜가 바뀌었으면 10). 행이 없으면 0 / 10.
    select coalesce(t.pending, 0), greatest(0, 10 - case when t.day = public.szf_day() then t.claimed_today else 0 end)
      into v_thanks, v_left from (select 1) o left join public.szf_thanks t on t.uid = me;
    return jsonb_build_object('arrived', arrived, 'transit', transit, 'thanks', v_thanks, 'thanks_left', v_left);
end
$$;

create or replace function public.szf_mail_open(id bigint) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid; v_id bigint := id; m public.szf_mail; v_now timestamptz; d public.szf_daily;
    prp int := 0; aly int := 0;
begin
    me := public.szf_guard();
    v_now := public.szf_now();
    select * into m from public.szf_mail x where x.id = v_id and x.to_uid = me for update;
    if m.id is null then raise exception 'szf:no_mail'; end if;
    if m.opened_at is not null then raise exception 'szf:opened'; end if;
    if m.deliver_at > v_now or m.sent_at <= v_now - interval '14 days'
       or m.from_uid = any(public.szf_blocks_of(me)) or cardinality(public.szf_banned_of(array[m.from_uid])) > 0
       or not (m.from_uid = any(public.szf_partners(me))) then
        raise exception 'szf:no_mail';
    end if;
    if m.kind = 'pod' then
        d := public.szf_daily_lock(me, public.szf_day());
        if d.pods_opened >= 5 then raise exception 'szf:pod_open_limit'; end if;
        update public.szf_daily set pods_opened = pods_opened + 1 where uid = me and day = d.day;
        if m.id % 2 = 0 then prp := 8; else aly := 5; end if;
    end if;
    update public.szf_mail set opened_at = v_now where id = m.id;
    return jsonb_build_object('kind', m.kind, 'reward', jsonb_build_object('prp', prp, 'aly', aly, 'dat', 0));
end
$$;

create or replace function public.szf_dest_view(dest text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid := auth.uid(); v_dest text := dest; v_clears int := 0; v_first uuid; v_first_nick text;
    lk uuid[] := '{}'; blk uuid[] := '{}'; cand uuid[]; ban uuid[]; v_list jsonb; v_mine jsonb;
begin
    if public.szf_dest_sec(v_dest) is null then raise exception 'szf:bad_arg'; end if;
    select d.clears, d.first_uid into v_clears, v_first from public.szf_dest d where d.dest = v_dest;
    v_clears := coalesce(v_clears, 0);
    if me is not null then
        lk := array(select l.b from public.szf_links l where l.a = me union all select l.a from public.szf_links l where l.b = me);
        blk := public.szf_blocks_of(me);
    end if;
    cand := array(select t.uid from (select b.uid from public.szf_beacons b where b.dest = v_dest
                                      order by b.acks desc, b.created_at desc limit 40) t)
         || array(select b.uid from public.szf_beacons b where b.dest = v_dest and b.uid = any(lk));
    ban := public.szf_banned_of(cand || array_remove(array[v_first], null));
    select jsonb_agg(y.j order by y.lkd desc, y.acks desc, y.created_at desc, y.id) into v_list
      from (select jsonb_build_object('id', b.id, 'nickname', p.nickname, 'tpl', b.tpl, 'word', b.word, 'acks', b.acks,
                                      'mine', false, 'acked', a.uid is not null, 'linked', b.uid = any(lk)) as j,
                   (b.uid = any(lk)) as lkd, b.acks, b.created_at, b.id
              from public.szf_beacons b
              join public.profiles p on p.id = b.uid
              left join public.szf_acks a on a.beacon_id = b.id and a.uid = me
             where b.dest = v_dest and b.uid = any(cand) and b.uid is distinct from me
               and not (b.uid = any(blk)) and not (b.uid = any(ban))
             order by (b.uid = any(lk)) desc, b.acks desc, b.created_at desc, b.id limit 3) y;
    v_list := coalesce(v_list, '[]'::jsonb);
    if me is not null then
        select jsonb_build_object('id', b.id, 'nickname', p.nickname, 'tpl', b.tpl, 'word', b.word, 'acks', b.acks,
                                  'mine', true, 'acked', false, 'linked', false) into v_mine
          from public.szf_beacons b join public.profiles p on p.id = b.uid where b.dest = v_dest and b.uid = me;
        if v_mine is not null then v_list := v_list || jsonb_build_array(v_mine); end if;
    end if;
    if v_first is not null and not (v_first = any(ban)) then
        select p.nickname into v_first_nick from public.profiles p where p.id = v_first;
    end if;
    return jsonb_build_object('clears', v_clears,
        'first', case when v_first_nick is null then null else jsonb_build_object('nickname', v_first_nick) end,
        'beacons', v_list);
end
$$;

create or replace function public.szf_clear(dest text, kind text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid; v_dest text := dest; v_kind text := kind; v_sec int; d int; r public.szf_daily; v_bloc text;
    want int; ckey text; added int := 0; v_keys text[]; v_clears int; v_pts int;
begin
    me := public.szf_guard();
    v_sec := public.szf_dest_sec(v_dest);
    if v_sec is null or v_kind is null or v_kind not in ('clear', 'daily', 'war') then raise exception 'szf:bad_arg'; end if;
    d := public.szf_day();
    r := public.szf_daily_lock(me, d);
    v_keys := r.keys; v_pts := r.pts;
    if v_kind = 'clear' then
        insert into public.szf_clears (uid, dest) values (me, v_dest) on conflict do nothing;
        if found then
            insert into public.szf_dest (dest, clears, first_uid, first_at) values (v_dest, 1, me, public.szf_now())
                on conflict (dest) do update set clears = public.szf_dest.clears + 1;
        end if;
    elsif not exists (select 1 from public.szf_clears c where c.uid = me and c.dest = v_dest) then
        raise exception 'szf:not_cleared';
    end if;
    v_bloc := public.szf_bloc_of(me);
    want := case v_kind when 'clear' then 1 when 'daily' then 2 else 3 end;
    ckey := case v_kind when 'clear' then 'd:' || v_dest when 'daily' then 'q' else 'w:' || v_dest end;
    if v_bloc is not null and not (ckey = any(v_keys)) then
        added := least(want, greatest(0, 20 - v_pts));
        v_keys := v_keys || ckey;
        if added > 0 then
            -- 칸의 집계 행을 잠가 같은 칸에 동시에 쓰는 사람들을 줄 세운다(점수를 처음부터 다시 계산하므로)
            insert into public.szf_tally (day, sec, bloc) values (d, v_sec, v_bloc) on conflict do nothing;
            perform 1 from public.szf_tally t where t.day = d and t.sec = v_sec and t.bloc = v_bloc for update;
            insert into public.szf_contrib as c (day, sec, bloc, uid, pts) values (d, v_sec, v_bloc, me, added)
                on conflict (day, sec, bloc, uid) do update set pts = c.pts + excluded.pts;
            perform public.szf_tally_refresh(d, v_sec, v_bloc);
            insert into public.szf_season_part (season, uid, bloc) values (public.szf_season_of(d), me, v_bloc) on conflict do nothing;
        end if;
        v_pts := v_pts + added;
        update public.szf_daily set pts = v_pts, keys = v_keys where uid = me and day = d;
    end if;
    select x.clears into v_clears from public.szf_dest x where x.dest = v_dest;
    return jsonb_build_object('clears', coalesce(v_clears, 0), 'pts_added', added, 'pts_today', v_pts);
end
$$;

create or replace function public.szf_beacon_put(dest text, tpl int, word int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare me uuid; v_dest text := dest; v_tpl int := tpl; v_word int := word; v_id bigint; o_tpl int; o_word int;
begin
    me := public.szf_guard();
    perform public.szf_need_profile(me);
    if public.szf_dest_sec(v_dest) is null or v_tpl is null or v_tpl not between 0 and 11
       or v_word is null or v_word not between 0 and 39 then
        raise exception 'szf:bad_arg';
    end if;
    if not exists (select 1 from public.szf_clears c where c.uid = me and c.dest = v_dest) then raise exception 'szf:not_cleared'; end if;
    select b.id, b.tpl, b.word into v_id, o_tpl, o_word from public.szf_beacons b where b.dest = v_dest and b.uid = me for update;
    if v_id is null then
        insert into public.szf_beacons (dest, uid, tpl, word, created_at) values (v_dest, me, v_tpl, v_word, public.szf_now());
    elsif o_tpl <> v_tpl or o_word <> v_word then
        update public.szf_beacons set tpl = v_tpl, word = v_word, acks = 0, created_at = public.szf_now() where id = v_id;
        delete from public.szf_acks where beacon_id = v_id;
    end if;
    return jsonb_build_object('ok', true);
end
$$;

create or replace function public.szf_beacon_ack(id bigint) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare me uuid; v_id bigint := id; v_author uuid; v_dest text;
begin
    me := public.szf_guard();
    -- 표지 행을 공유 잠금으로 잡는다: 작성자가 동시에 글을 바꾸는 중이면(응답 초기화) 그것이 끝난 뒤 새 글에 응답한다
    select b.uid, b.dest into v_author, v_dest from public.szf_beacons b where b.id = v_id for share;
    if v_author is null then raise exception 'szf:no_beacon'; end if;
    if v_author = me then raise exception 'szf:self'; end if;
    if v_author = any(public.szf_blocks_of(me)) or cardinality(public.szf_banned_of(array[v_author])) > 0 then
        raise exception 'szf:no_beacon';
    end if;
    insert into public.szf_acks (beacon_id, uid) values (v_id, me) on conflict do nothing;
    if not found then raise exception 'szf:acked'; end if;
    update public.szf_beacons set acks = acks + 1 where id = v_id;
    -- 감사는 (목적지, 작성자, 응답자) 한 쌍당 평생 한 번. 글을 바꿔 응답을 초기화해도 같은 사람이 감사를 다시 만들 수 없다.
    insert into public.szf_ack_hist (dest, author, acker) values (v_dest, v_author, me) on conflict do nothing;
    if found then
        insert into public.szf_thanks as t (uid, pending) values (v_author, 1)
            on conflict (uid) do update set pending = t.pending + 1;
    end if;
    return jsonb_build_object('ok', true);
end
$$;

create or replace function public.szf_thanks_claim() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid; d int := public.szf_day(); t public.szf_thanks; n int := 0;
begin
    me := public.szf_guard();
    select * into t from public.szf_thanks x where x.uid = me for update;
    if t.uid is not null then
        if t.day <> d then t.claimed_today := 0; end if;
        n := greatest(0, least(t.pending, 10 - t.claimed_today));
        update public.szf_thanks set pending = pending - n, day = d, claimed_today = t.claimed_today + n where uid = me;
    end if;
    return jsonb_build_object('thanks', n, 'reward', jsonb_build_object('prp', 0, 'aly', 0, 'dat', n));
end
$$;

-- 길 밝히기: 링크한 사람 중 그 목적지에 중계기를 가진 한 사람을 골라 준다(같은 사람은 하루 한 번).
create or replace function public.szf_light(dest text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
    me uuid; v_dest text := dest; d int; r public.szf_daily; lk uuid[]; v_pick uuid; v_nick text; ban uuid[]; blk uuid[];
begin
    me := public.szf_guard();
    if public.szf_dest_sec(v_dest) is null then raise exception 'szf:bad_arg'; end if;
    d := public.szf_day();
    r := public.szf_daily_lock(me, d);
    lk := array(select l.b from public.szf_links l where l.a = me union all select l.a from public.szf_links l where l.b = me);
    ban := public.szf_banned_of(lk);
    blk := public.szf_blocks_of(me);
    select z.uid into v_pick from public.szf_pilots z
     where z.uid = any(lk) and v_dest = any(z.relays) and not (z.uid = any(ban)) and not (z.uid = any(blk))
       and not (('l:' || z.uid::text) = any(r.keys))
     order by z.uid limit 1;
    if v_pick is null then return jsonb_build_object('by', null); end if;
    update public.szf_daily set keys = keys || ('l:' || v_pick::text) where uid = me and day = d;
    select p.nickname into v_nick from public.profiles p where p.id = v_pick;
    return jsonb_build_object('by', jsonb_build_object('uid', v_pick, 'nickname', v_nick));
end
$$;

create or replace function public.szf_world() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
    me uuid := auth.uid(); v_now timestamptz := public.szf_now(); d int := public.szf_day();
    cur int := public.szf_season_of(public.szf_day());
    elapsed int := floor(extract(epoch from public.szf_now()) + 32400 - public.szf_day() * 86400.0)::int;   -- 통제 시간 자정부터 지난 초
    my_sec int; my_bloc text; my_pts int := 0; secs jsonb; held jsonb; prev jsonb := null; ps record;
begin
    perform public.szf_season_close(cur - 1);
    if me is not null then
        select z.sec into my_sec from public.szf_pilots z where z.uid = me;
        my_bloc := public.szf_bloc_of(me);
        select y.pts into my_pts from public.szf_daily y where y.uid = me and y.day = d;
    end if;
    my_sec := coalesce(my_sec, 1); my_pts := coalesce(my_pts, 0);
    with s as (select n as sec, (public.szf_lag_seconds(my_sec, n) <= elapsed) as fresh from generate_series(1, 8) n),
         sd as (select s.sec, s.fresh, case when s.fresh then d else d - 1 end as dy from s),
         g as (select sd.sec, sd.fresh, sd.dy, b.bloc, coalesce(t.pts, 0) as pts, coalesce(t.people, 0) as people,
                      coalesce(t.score, 0::numeric) as sc
                 from sd cross join (values ('commons'), ('league'), ('assembly'), ('choir')) as b (bloc)
                 left join public.szf_tally t on t.day = sd.dy and t.sec = sd.sec and t.bloc = b.bloc),
         r as (select g.*, rank() over (partition by g.sec order by g.sc desc) as rk from g),
         o as (select r.*, count(*) filter (where r.rk = 1) over (partition by r.sec) as n_top from r)
    select jsonb_agg(jsonb_build_object('sec', z.sec, 'fresh', z.fresh, 'day', z.dy, 'blocs', z.blocs, 'owner', z.own) order by z.sec)
      into secs
      from (select o.sec, bool_and(o.fresh) as fresh, min(o.dy) as dy,
                   jsonb_object_agg(o.bloc, jsonb_build_object('score', round(o.sc, 3)::float8, 'people', o.people)) as blocs,
                   min(o.bloc) filter (where o.rk = 1 and o.n_top = 1 and o.sc > 0) as own
              from o group by o.sec) z;
    select coalesce(jsonb_object_agg(h.o_bloc, h.o_cells), '{}'::jsonb) into held
      from public.szf_cells_held(public.szf_season_start(cur), d - 1) h;
    if cur >= 1 then
        select s.winner_bloc, s.closed_at into ps from public.szf_season s where s.season = cur - 1;
        if found then
            prev := jsonb_build_object('season', cur - 1, 'winner', ps.winner_bloc, 'can_claim',
                me is not null
                and exists (select 1 from public.szf_season_part sp where sp.season = cur - 1 and sp.uid = me)
                and not exists (select 1 from public.szf_season_claims sc where sc.season = cur - 1 and sc.uid = me));
        end if;
    end if;
    return jsonb_build_object('day', d, 'season', cur, 'days_left', public.szf_season_start(cur + 1) - d,
        'my', jsonb_build_object('bloc', my_bloc, 'pts_today', my_pts),
        'secs', secs, 'held', held, 'prev', prev);
end
$$;

create or replace function public.szf_season_claim(season int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare me uuid; v_season int := season; v_winner text; v_won boolean; v_has boolean; v_pods int;
begin
    me := public.szf_guard();
    if v_season is null or v_season < 0 then raise exception 'szf:bad_arg'; end if;
    if v_season >= public.szf_season_of(public.szf_day()) then raise exception 'szf:not_closed'; end if;
    if v_season < public.szf_season_of(public.szf_day()) - 1 then raise exception 'szf:bad_arg'; end if;   -- 수령은 직전 시즌만
    perform public.szf_season_close(v_season);
    if exists (select 1 from public.szf_season_claims c where c.season = v_season and c.uid = me) then raise exception 'szf:claimed'; end if;
    select s.winner_bloc into v_winner from public.szf_season s where s.season = v_season;
    select count(*) > 0, coalesce(bool_or(sp.bloc = v_winner), false) into v_has, v_won
      from public.szf_season_part sp where sp.season = v_season and sp.uid = me;
    if not v_has then raise exception 'szf:no_part'; end if;
    v_pods := case when v_won then 3 else 1 end;
    insert into public.szf_season_claims (season, uid, pods) values (v_season, me, v_pods) on conflict do nothing;
    if not found then raise exception 'szf:claimed'; end if;
    return jsonb_build_object('pods', v_pods, 'won', v_won, 'winner', v_winner,
        'reward', jsonb_build_object('prp', 8 * v_pods, 'aly', 0, 'dat', 0));
end
$$;

-- ---------------------------------------------------------------------
-- 4. 권한 — 이 파일의 szf_ 함수는 전부 기본 권한을 걷고, 아래 목록만 연다
--    성채전 파일(2026-12-11-frontier-siege.sql)의 함수(szf_siege_% · szf_keep_share)와 표(szf_keep · szf_siege_%)는 그 파일이 자기 권한을 정하고 자기 자가 시험이 지킨다 —
--    이 파일을 뒤에 다시 돌려도 그쪽 권한을 걷지 않는다. 남의 이름을 '건너뛰는' 방식이라, 이 파일에 함수를 더하면 자동으로 걷는 쪽(닫힌 쪽)에 든다.
-- ---------------------------------------------------------------------
do $grants$
declare f record;
begin
    for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
              where p.pronamespace = 'public'::regnamespace and p.proname like 'szf\_%'
                and p.proname not like 'szf\_siege\_%' and p.proname <> 'szf_keep_share' loop
        execute format('revoke all on function %s from public, anon, authenticated', f.sig);
        if f.proname in ('szf_ping', 'szf_dest_view', 'szf_world', 'szf_lag_seconds') then
            execute format('grant execute on function %s to anon, authenticated', f.sig);
        elsif f.proname in ('szf_me_sync', 'szf_pledge', 'szf_key_set', 'szf_names', 'szf_hs_offer', 'szf_hs_accept', 'szf_hs_peek', 'szf_links', 'szf_unlink',
                            'szf_mail_send', 'szf_mail_box', 'szf_mail_open', 'szf_clear', 'szf_beacon_put', 'szf_beacon_ack',
                            'szf_thanks_claim', 'szf_season_claim', 'szf_light') then
            execute format('grant execute on function %s to authenticated', f.sig);
        end if;
    end loop;
end
$grants$;

-- 차단하는 순간 링크·대기 우편을 끊는 트리거. friendships 표가 있을 때만 건다(없는 DB 에서는 읽기 때 가려 내는 것으로 충분하다 —
-- 표가 나중에 생기면 이 파일을 한 번 더 돌린다). 되돌리기(완전 삭제)에서는 이 트리거를 먼저 지운다.
do $trg$
begin
    if to_regclass('public.friendships') is not null then
        drop trigger if exists szf_on_block on public.friendships;
        create trigger szf_on_block after insert or update of status on public.friendships
            for each row when (new.status = 'blocked') execute function public.szf_on_block();
    end if;
end
$trg$;

-- ---------------------------------------------------------------------
-- 5. 자가 시험 — 가짜 사용자 셋으로 실제 흐름을 돌린다. 시험 행(사용자·표·시계)은 하위 트랜잭션을 되돌려 전부 사라진다.
--    하나라도 틀리면 예외 → 파일 전체가 취소된다. 가짜 사용자를 못 만드는 DB(트리거 등)면 사용자 없이 되는 부분만 시험하고 알린다.
-- ---------------------------------------------------------------------
create or replace function pg_temp.szf_t_ok(p_cond boolean, p_msg text) returns int language plpgsql as $$
begin
    if p_cond is not true then raise exception 'szf 자가 시험 실패: %', p_msg; end if;
    return 1;
end $$;
create or replace function pg_temp.szf_t_err(p_sql text, p_err text) returns int language plpgsql as $$
declare m text;
begin
    begin execute p_sql; exception when others then m := sqlerrm; end;
    if m is distinct from p_err then
        raise exception 'szf 자가 시험 실패: [%] 기대 % / 실제 %', p_sql, p_err, coalesce(m, '(오류 없음)');
    end if;
    return 1;
end $$;
create or replace function pg_temp.szf_t_as(p_uid uuid) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
    perform set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
end $$;

-- 시험용 기기 키: 87자 무작위(운영 데이터의 키와 겹치지 않는다)
create or replace function pg_temp.szf_t_key(p_seed text) returns text language sql as $$
    select left(md5(p_seed || random()::text) || md5(random()::text || p_seed) || md5(clock_timestamp()::text || p_seed), 86) || 'A'
$$;

do $selftest$
declare
    n int := 0; v_full boolean := false; v_err text := ''; v_can_role boolean := false; v_ok boolean;
    ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
    ud uuid := gen_random_uuid(); ue uuid := gen_random_uuid();
    t0 timestamptz := make_timestamptz(2099, 3, 5, 12, 0, 0, 'UTC');   -- 운영 데이터와 겹치지 않는 먼 날짜
    v0 int;
    d0 int; s0 int; code text; r jsonb; mid bigint; i int; v_nick_a text; v_bad text; v_c0 numeric;
    k1 text; k2 text; k3 text; k4 text; k5 text; k6 text; code2 text;
begin
    begin
        -- 사용자가 필요 없는 것
        n := n + pg_temp.szf_t_ok(public.szf_lag_seconds(1, 1) = 10 and public.szf_lag_seconds(1, 2) = 120
                and public.szf_lag_seconds(2, 4) = 600 and public.szf_lag_seconds(1, 4) = 1800
                and public.szf_lag_seconds(1, 5) = 7200 and public.szf_lag_seconds(1, 6) = 21600
                and public.szf_lag_seconds(8, 1) = 21600 and public.szf_lag_seconds(null, 99) = 21600, '빛 지연표');
        n := n + pg_temp.szf_t_ok(public.szf_dest_sec('m01') = 1 and public.szf_dest_sec('m06') = 1 and public.szf_dest_sec('m07') = 2
                and public.szf_dest_sec('m29') = 5 and public.szf_dest_sec('m47') = 8 and public.szf_dest_sec('m48') is null
                and public.szf_dest_sec('x') is null, '목적지→섹터');
        -- 시계 한 벌: 주·시즌·요일(20458 = 월요일 0주)
        n := n + pg_temp.szf_t_ok(public.szf_kweek(20458) = 0 and public.szf_kweek(20464) = 0 and public.szf_kweek(20465) = 1
                and public.szf_kweek(20457) = -1 and public.szf_kseason(3) = 0 and public.szf_kseason(4) = 1 and public.szf_kseason(-1) = -1
                and public.szf_season_of(20458 + 27) = 0 and public.szf_season_of(20458 + 28) = 1 and public.szf_season_start(2) = 20458 + 56
                and public.szf_kdow(20458) = 0 and public.szf_kdow(20463) = 5 and public.szf_kdow(20464) = 6 and public.szf_kdow(20465) = 0
                and public.szf_kdow(20457) = 6, '주·시즌·요일 계산');
        -- 권한: 함수는 정확한 집합만, 표·시퀀스는 아무도 직접 못 쓴다
        select string_agg(p.proname, ',' order by p.proname) into v_bad from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname like 'szf\_%' and p.proname not like 'szf\_siege\_%' and p.proname <> 'szf_keep_share'
           and has_function_privilege('anon', p.oid, 'execute');
        n := n + pg_temp.szf_t_ok(v_bad = 'szf_dest_view,szf_lag_seconds,szf_ping,szf_world', '손님에게 열린 함수는 정확히 넷: ' || coalesce(v_bad, ''));
        select string_agg(p.proname, ',' order by p.proname) into v_bad from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname like 'szf\_%' and p.proname not like 'szf\_siege\_%' and p.proname <> 'szf_keep_share'
           and has_function_privilege('authenticated', p.oid, 'execute');
        n := n + pg_temp.szf_t_ok(v_bad = 'szf_beacon_ack,szf_beacon_put,szf_clear,szf_dest_view,szf_hs_accept,szf_hs_offer,szf_hs_peek,szf_key_set,szf_lag_seconds,szf_light,'
                || 'szf_links,szf_mail_box,szf_mail_open,szf_mail_send,szf_me_sync,szf_names,szf_ping,szf_pledge,szf_season_claim,szf_thanks_claim,'
                || 'szf_unlink,szf_world', '로그인 사용자에게 열린 함수 집합: ' || coalesce(v_bad, ''));
        n := n + pg_temp.szf_t_ok(not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname like 'szf\_%'
                    and c.relname <> 'szf_keep' and c.relname not like 'szf\_siege\_%'
                    and c.relkind = 'r' and (has_table_privilege('anon', c.oid, 'select, insert, update, delete')
                         or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete')
                         or not c.relrowsecurity))
                and not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname like 'szf\_%'
                    and c.relname <> 'szf_keep' and c.relname not like 'szf\_siege\_%'
                    and c.relkind = 'S' and (has_sequence_privilege('anon', c.oid, 'usage, select, update')
                         or has_sequence_privilege('authenticated', c.oid, 'usage, select, update')))
                and not exists (select 1 from pg_policies where schemaname = 'public' and tablename like 'szf\_%'
                    and tablename <> 'szf_keep' and tablename not like 'szf\_siege\_%'), '표·시퀀스 권한·RLS');
        begin
            if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
                set local role anon; reset role; set local role authenticated; reset role; v_can_role := true;
            end if;
        exception when others then
            reset role; v_can_role := false;
        end;
        update public.szf_clock set t = t0, hk_rate = 0 where id = 1;
        d0 := public.szf_day(); s0 := public.szf_season_of(d0);
        perform pg_temp.szf_t_as(null);
        n := n + pg_temp.szf_t_err('select public.szf_hs_offer()', 'szf:login');
        n := n + pg_temp.szf_t_err('select public.szf_clear(''m01'', ''clear'')', 'szf:login');
        n := n + pg_temp.szf_t_ok((public.szf_ping() ->> 'uid') is null and (public.szf_ping() ->> 'day')::int = d0, '손님 ping');
        n := n + pg_temp.szf_t_ok((public.szf_ping() ->> 'now_ms')::bigint = floor(extract(epoch from t0) * 1000)::bigint
                and (public.szf_ping() ->> 'susp')::boolean is false and d0 = floor((extract(epoch from t0) + 32400) / 86400)::int, 'ping now_ms·susp·통제 시간 날짜');
        update public.szf_clock set t = make_timestamptz(2099, 3, 5, 14, 59, 59, 'UTC') where id = 1;
        v0 := public.szf_day();
        update public.szf_clock set t = make_timestamptz(2099, 3, 5, 15, 0, 0, 'UTC') where id = 1;
        n := n + pg_temp.szf_t_ok(public.szf_day() = v0 + 1, '하루는 15:00:00Z(한국 자정)에 바뀐다');
        update public.szf_clock set t = t0 where id = 1;
        n := n + pg_temp.szf_t_ok(jsonb_array_length(public.szf_world() -> 'secs') = 8, '손님 세계 전선 8섹터');
        n := n + pg_temp.szf_t_ok(jsonb_typeof(public.szf_dest_view('m01') -> 'beacons') = 'array', '손님 목적지 보기');

        -- 가짜 사용자. 가입 트리거가 프로필을 이미 만들었으면(unique_violation) 그것을 쓴다.
        begin
            insert into auth.users (id) values (ua), (ub), (uc), (ud), (ue);
            begin
                insert into public.profiles (id, nickname) values (ua, 'SzfA' || substr(md5(ua::text), 1, 8)),
                    (ub, 'SzfB' || substr(md5(ub::text), 1, 8)), (uc, 'SzfC' || substr(md5(uc::text), 1, 8)),
                    (ud, 'SzfD' || substr(md5(ud::text), 1, 8)), (ue, 'SzfE' || substr(md5(ue::text), 1, 8));
            exception when unique_violation then
                null;
            end;
            if (select count(*) from public.profiles where id in (ua, ub, uc, ud, ue)) <> 5 then
                raise exception '프로필 5개가 만들어지지 않았다';
            end if;
            select p.nickname into v_nick_a from public.profiles p where p.id = ua;
            v_full := true;
        exception when others then
            v_full := false; v_err := sqlerrm;
        end;
        if not v_full and coalesce(current_setting('szf.allow_partial', true), '') <> 'on' then
            raise exception 'szf 자가 시험 실패: 가짜 계정을 만들 수 없어 실제 흐름을 시험하지 못했다 (%). 이 문구를 알려 주세요. 부분 시험만 허용하려면 먼저 select set_config(''szf.allow_partial'', ''on'', false); 를 Run 한 뒤 이 파일을 다시 Run.', left(v_err, 200);
        end if;
        if v_full then
            -- E: 틀린 악수 코드 20번까지만 — 그 뒤는 szf:rate. 정상 반환이라 계수가 남는다.
            perform pg_temp.szf_t_as(ue);
            for i in 1..10 loop
                r := public.szf_hs_accept('AAAAAAAA');
                if r ->> 'error' is distinct from 'hs_bad' or (r ->> 'ok')::boolean then raise exception 'szf 자가 시험 실패: 틀린 코드가 hs_bad 로 안 돌아온다 %', r; end if;
            end loop;
            for i in 1..10 loop      -- 미리 보기의 틀린 코드도 같은 계수에 센다(악수 10 + 미리 보기 10 = 20)
                r := public.szf_hs_peek('AAAAAAAA');
                if r ->> 'error' is distinct from 'hs_bad' or r ->> 'reason' is distinct from 'bad' or (r ->> 'ok')::boolean then raise exception 'szf 자가 시험 실패: 미리 보기의 틀린 코드가 hs_bad 로 안 돌아온다 %', r; end if;
            end loop;
            n := n + pg_temp.szf_t_err('select public.szf_hs_accept(''AAAAAAAA'')', 'szf:rate');
            n := n + pg_temp.szf_t_err('select public.szf_hs_peek(''AAAAAAAA'')', 'szf:rate');   -- 미리 보기가 악수와 같은 틀린 코드 계수를 쓴다
            update public.szf_clock set t = t0 + interval '11 minutes' where id = 1;      -- 10분 창이 넘어가면 틀린 횟수가 다시 센다
            n := n + pg_temp.szf_t_ok(public.szf_hs_peek('AAAAAAAA') ->> 'error' = 'hs_bad' and public.szf_hs_accept('AAAAAAAA') ->> 'error' = 'hs_bad', '10분이 지나면 미리 보기·악수 잠금이 풀린다');
            update public.szf_clock set t = t0 + interval '61 seconds' where id = 1;
            for i in 1..30 loop perform public.szf_unlink(ua); end loop;
            n := n + pg_temp.szf_t_err(format('select public.szf_unlink(%L)', ua), 'szf:rate');
            update public.szf_clock set t = t0 where id = 1;
            -- D: 연합 변경은 시즌당 1회
            perform pg_temp.szf_t_as(ud);
            perform public.szf_pledge('choir'); perform public.szf_pledge('assembly');
            r := public.szf_pledge('commons');
            n := n + pg_temp.szf_t_ok((r ->> 'ok')::boolean is false and r ->> 'error' = 'bloc_locked' and (r ->> 'unlock_week')::int = (public.szf_kseason(public.szf_week()) + 1) * 4,
                '연합 변경은 시즌당 1회 — 잠기면 풀리는 주를 알려 준다');
            -- 기기 키: 모양 · 기기마다 하나(최대 4) · 같은 키는 세지 않는다 · 하루 새 키 5개 · 오래 안 쓴 것부터 밀려난다
            k1 := pg_temp.szf_t_key('1'); k2 := pg_temp.szf_t_key('2'); k3 := pg_temp.szf_t_key('3');
            k4 := pg_temp.szf_t_key('4'); k5 := pg_temp.szf_t_key('5'); k6 := pg_temp.szf_t_key('6');
            n := n + pg_temp.szf_t_err('select public.szf_key_set(''short'')', 'szf:key_bad');
            n := n + pg_temp.szf_t_err('select public.szf_key_set(null)', 'szf:key_bad');
            n := n + pg_temp.szf_t_ok((public.szf_key_set(k1) ->> 'n')::int = 1 and (public.szf_key_set(k1) ->> 'n')::int = 1, '키 등록(같은 키는 통과)');
            perform public.szf_key_set(k2); perform public.szf_key_set(k3); perform public.szf_key_set(k4);
            r := public.szf_key_set(k1);       -- (같은 식 안의 select 는 호출 전 스냅샷을 본다 — 호출과 확인을 문장으로 나눈다)
            n := n + pg_temp.szf_t_ok((r ->> 'n')::int = 4 and (select y.key_sets from public.szf_daily y where y.uid = ud and y.day = d0) = 4,
                '이미 올린 키를 다시 올리면 하루 한도에 세지 않는다(새 키 4개)');
            r := public.szf_key_set(k5);                   -- 다섯째 새 키 — 가장 오래 안 쓴 k2 가 밀려난다(k1 은 방금 다시 써서 최근)
            n := n + pg_temp.szf_t_ok((r ->> 'n')::int = 4 and not exists (select 1 from public.szf_keys x where x.uid = ud and x.pk = k2)
                    and (select count(*) from public.szf_keys x where x.uid = ud) = 4, '키는 한 계정에 최대 4개 — 가장 오래 안 쓴 것이 밀려난다');
            n := n + pg_temp.szf_t_ok(public.szf_pks_of(ud) = array[k5, k4, k3, k1], '키 순서는 가장 최근에 올린 것부터(다시 쓴 k1 은 앞으로 오지 않는다)');
            n := n + pg_temp.szf_t_err(format('select public.szf_key_set(%L)', k6), 'szf:key_limit');
            r := public.szf_key_set(k3);
            n := n + pg_temp.szf_t_ok((r ->> 'ok')::boolean and (select y.key_sets from public.szf_daily y where y.uid = ud and y.day = d0) = 5
                    and public.szf_pks_of(ud) = array[k5, k4, k3, k1], '한도가 차 있어도 내 키를 다시 쓰는 것은 통과하고 세지 않으며 공개 순서를 못 바꾼다(접속 기기를 엿보지 못하게)');
            n := n + pg_temp.szf_t_ok((select z.pk from public.szf_pilots z where z.uid = ud) = k5
                    and (select z.pk_at from public.szf_pilots z where z.uid = ud) = (select x.set_at from public.szf_keys x where x.uid = ud and x.pk = k5),
                'szf_pilots.pk · pk_at 는 가장 최근에 올린 키와 그 올린 시각을 따라간다');
            r := public.szf_key_set(k3 || '=');            -- 내 키의 패딩 표기: 같은 키로 보고 통과, 새 키로 세지 않고 두 개로 불지 않는다
            n := n + pg_temp.szf_t_ok((r ->> 'ok')::boolean and (r ->> 'n')::int = 4 and not exists (select 1 from public.szf_keys x where x.uid = ud and x.pk = k3 || '=')
                    and (select y.key_sets from public.szf_daily y where y.uid = ud and y.day = d0) = 5, '내 키의 패딩 표기는 같은 키(새 키로 안 세고 키가 불지 않는다)');
            n := n + pg_temp.szf_t_err(format('select public.szf_key_set(%L)', left(k3, 86) || 'B'), 'szf:key_bad');   -- 끝 글자 표기만 다른 별칭은 모양에서 거절
            n := n + pg_temp.szf_t_err(format('select public.szf_key_set(%L)', k3 || 'Q'), 'szf:key_bad');
            -- A: 섹터 1 · 연합 commons / B: 섹터 4 · league
            perform pg_temp.szf_t_as(ua);
            perform public.szf_me_sync(3, 1, 5, array['m01', 'zz', 'm01']);
            r := public.szf_pledge('commons');
            n := n + pg_temp.szf_t_ok(r ->> 'bloc' = 'commons' and r -> 'relays' = '["m01"]'::jsonb, '서약·릴레이 거름');
            n := n + pg_temp.szf_t_err(format('select public.szf_me_sync(0, 1, 0, array_fill(''m01''::text, array[65]))'), 'szf:bad_arg');
            perform pg_temp.szf_t_as(ub);
            perform public.szf_me_sync(2, 4, 9, '{}');
            perform public.szf_pledge('league');
            -- 키는 한 계정에만: 남이 가진 키(끝 패딩만 다른 표기 포함)는 못 올린다
            perform pg_temp.szf_t_as(ua);
            n := n + pg_temp.szf_t_err(format('select public.szf_key_set(%L)', k5), 'szf:key_taken');
            n := n + pg_temp.szf_t_err(format('select public.szf_key_set(%L)', k5 || '='), 'szf:key_taken');
            n := n + pg_temp.szf_t_ok((public.szf_key_set(k6) ->> 'n')::int = 1 and not exists (select 1 from public.szf_keys x where x.uid = ua and x.pk = k5), '남의 키는 못 올리고 다른 키는 올린다');
            -- 악수
            perform pg_temp.szf_t_as(ua);
            code := public.szf_hs_offer() ->> 'code';
            n := n + pg_temp.szf_t_ok(code ~ '^[A-Z2-9]{8}$', '악수 코드 모양');
            -- 미리 보기: 내 코드는 mine, 남의 코드는 주인이 보이고 코드는 소모되지 않는다
            r := public.szf_hs_peek(code);
            n := n + pg_temp.szf_t_ok((r ->> 'ok')::boolean and (r ->> 'mine')::boolean and (r ->> 'uid')::uuid = ua and r ->> 'bloc' = 'commons', '미리 보기: 내 코드는 mine');
            n := n + pg_temp.szf_t_err(format('select public.szf_hs_accept(%L)', code), 'szf:hs_self');
            perform pg_temp.szf_t_as(ub);
            r := public.szf_hs_peek(lower(code));
            n := n + pg_temp.szf_t_ok((r ->> 'ok')::boolean and (r ->> 'uid')::uuid = ua and not (r ->> 'mine')::boolean and not (r ->> 'linked')::boolean
                    and r ->> 'nickname' = v_nick_a and (r ->> 'pilot')::int = 3, '미리 보기: 남의 코드는 주인이 보이고 아직 링크가 아니다');
            perform public.szf_hs_peek(code);
            v_bad := code;
            n := n + pg_temp.szf_t_ok(not exists (select 1 from public.szf_hs h where h.code = v_bad and h.used_at is not null)
                    and not exists (select 1 from public.szf_links l where l.a = least(ua, ub) and l.b = greatest(ua, ub))
                    and not exists (select 1 from public.szf_hs_fail f where f.uid = ub), '미리 보기는 코드를 쓰지도 링크를 만들지도 않고 맞는 코드는 틀린 횟수에 안 센다');
            r := public.szf_hs_accept(lower(code));
            n := n + pg_temp.szf_t_ok((r ->> 'uid')::uuid = ua and (r ->> 'ok')::boolean, '악수 받기');
            n := n + pg_temp.szf_t_ok(public.szf_hs_accept(code) ->> 'error' = 'hs_bad', '한 번 쓴 코드는 hs_bad');
            n := n + pg_temp.szf_t_ok(public.szf_hs_peek(code) = jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad'), '쓴 코드는 미리 보기도 틀린 코드와 글자까지 같은 답');
            n := n + pg_temp.szf_t_ok(jsonb_array_length(public.szf_links()) = 1 and (public.szf_links() -> 0 ->> 'uid')::uuid = ua, '링크 목록');
            n := n + pg_temp.szf_t_ok(public.szf_links() -> 0 ->> 'sec' = '1' and not (public.szf_links() -> 0 ? 'upd'), '링크 항목에 활동 시각이 없다');
            n := n + pg_temp.szf_t_ok(public.szf_links() -> 0 ->> 'pk' = k6 and public.szf_links() -> 0 -> 'pks' = to_jsonb(array[k6]), '링크 목록도 pk · pks 를 싣는다');
            n := n + pg_temp.szf_t_ok((public.szf_hs_peek(code) ->> 'ok')::boolean is false, '(링크가 된 뒤 쓴 코드는 미리 보기도 거절)');
            -- 길 밝히기(A 가 m01 에 중계기): B 는 한 번만
            r := public.szf_light('m01');
            n := n + pg_temp.szf_t_ok((r -> 'by' ->> 'uid')::uuid = ua, '길 밝히기');
            n := n + pg_temp.szf_t_ok(public.szf_light('m01') -> 'by' = 'null'::jsonb, '같은 사람은 하루 한 번');
            -- 이름 조회: 입력 순서를 지킨다
            r := public.szf_names(array[uc, ua, ua, gen_random_uuid()]);
            n := n + pg_temp.szf_t_ok(jsonb_array_length(r) = 2, '이름 조회: 있는 계정만·중복 제거');
            perform pg_temp.szf_t_as(ud);
            n := n + pg_temp.szf_t_ok((public.szf_names(array[ud]) -> 0 ->> 'pk') = k5 and (public.szf_names(array[uc]) -> 0 -> 'pk') = 'null'::jsonb
                    and public.szf_names(array[ud]) -> 0 -> 'pks' = to_jsonb(array[k5, k4, k3, k1]) and public.szf_names(array[uc]) -> 0 -> 'pks' = '[]'::jsonb,
                '이름 조회가 기기 키를 싣는다(pk = 가장 최근에 올린 키 · pks = 올린 순 최대 4개 · 없으면 null / [])');
            perform pg_temp.szf_t_as(ub);
            -- 빛 우편: 섹터 1 → 4 = 30분
            perform pg_temp.szf_t_as(ua);
            r := public.szf_mail_send(ub, 'cheer', 5, 2);
            mid := (r ->> 'id')::bigint;
            n := n + pg_temp.szf_t_ok((r ->> 'deliver_at')::timestamptz = t0 + interval '30 minutes', '우편 도착 = 지연 30분');
            n := n + pg_temp.szf_t_err(format('select public.szf_mail_send(%L, ''cheer'', 99, 0)', ub), 'szf:bad_arg');
            n := n + pg_temp.szf_t_err(format('select public.szf_mail_send(%L, ''cheer'', 0, 0)', uc), 'szf:not_linked');
            perform pg_temp.szf_t_as(ub);
            r := public.szf_mail_box();
            n := n + pg_temp.szf_t_ok(jsonb_array_length(r -> 'arrived') = 0 and jsonb_array_length(r -> 'transit') = 1
                    and not (r -> 'transit' -> 0 ? 'uid') and not (r -> 'transit' -> 0 ? 'kind'), '도착 전: 오는 빛만, 보낸 사람 비공개');
            n := n + pg_temp.szf_t_err(format('select public.szf_mail_open(%s)', mid), 'szf:no_mail');
            update public.szf_clock set t = t0 + interval '30 minutes 1 second' where id = 1;
            r := public.szf_mail_box();
            n := n + pg_temp.szf_t_ok(jsonb_array_length(r -> 'arrived') = 1 and (r -> 'arrived' -> 0 ->> 'uid')::uuid = ua, '도착 뒤 우편함');
            r := public.szf_mail_open(mid);
            n := n + pg_temp.szf_t_ok(r ->> 'kind' = 'cheer' and (r -> 'reward' ->> 'prp')::int = 0, '응원 열기');
            n := n + pg_temp.szf_t_err(format('select public.szf_mail_open(%s)', mid), 'szf:opened');
            -- 쌍당 하루 10통은 받는 사람이 연 것과 무관 — 연 뒤에도 같은 수에서 막힌다
            perform pg_temp.szf_t_as(ua);
            for i in 1..9 loop perform public.szf_mail_send(ub, 'cheer', 1, 1); end loop;
            n := n + pg_temp.szf_t_err(format('select public.szf_mail_send(%L, ''cheer'', 1, 1)', ub), 'szf:mail_full');
            -- 포드: 하루 3개 (다음 날 한도가 풀린 뒤 시험)
            update public.szf_clock set t = t0 + interval '1 day 30 minutes 1 second' where id = 1;
            for i in 1..3 loop perform public.szf_mail_send(ub, 'pod'); end loop;
            n := n + pg_temp.szf_t_err(format('select public.szf_mail_send(%L, ''pod'')', ub), 'szf:pod_limit');
            update public.szf_clock set t = t0 + interval '30 minutes 1 second' where id = 1;
            -- 흔적·표지·감사
            select coalesce(max(x.clears), 0) into v0 from public.szf_dest x where x.dest = 'm01';   -- 이미 쌓인 데이터가 있어도 되게 상대값으로
            r := public.szf_clear('m01', 'clear');
            n := n + pg_temp.szf_t_ok((r ->> 'clears')::int = v0 + 1 and (r ->> 'pts_added')::int = 1, '개척 1점');
            r := public.szf_clear('m01', 'clear');
            n := n + pg_temp.szf_t_ok((r ->> 'clears')::int = v0 + 1 and (r ->> 'pts_added')::int = 0 and (r ->> 'pts_today')::int = 1, '같은 날 같은 곳은 멱등');
            r := public.szf_clear('m01', 'daily');
            n := n + pg_temp.szf_t_ok((r ->> 'pts_added')::int = 2 and (r ->> 'pts_today')::int = 3, '하루 임무 2점');
            perform public.szf_clear('m12', 'clear');
            n := n + pg_temp.szf_t_err('select public.szf_beacon_put(''m02'', 1, 1)', 'szf:not_cleared');
            n := n + pg_temp.szf_t_err('select public.szf_beacon_put(''m01'', 12, 1)', 'szf:bad_arg');
            perform public.szf_beacon_put('m01', 3, 7);
            perform pg_temp.szf_t_as(ub);
            perform public.szf_clear('m18', 'clear');
            r := public.szf_dest_view('m01');
            n := n + pg_temp.szf_t_ok((r ->> 'clears')::int = v0 + 1 and (v0 > 0 or r -> 'first' ->> 'nickname' = v_nick_a)
                    and (r -> 'beacons' -> 0 ->> 'linked')::boolean and (r -> 'beacons' -> 0 ->> 'tpl')::int = 3, '목적지 보기');
            perform public.szf_beacon_ack((r -> 'beacons' -> 0 ->> 'id')::bigint);
            n := n + pg_temp.szf_t_err(format('select public.szf_beacon_ack(%s)', r -> 'beacons' -> 0 ->> 'id'), 'szf:acked');
            perform pg_temp.szf_t_as(ua);
            r := public.szf_mail_box();
            n := n + pg_temp.szf_t_ok((r ->> 'thanks')::int = 1 and (r ->> 'thanks_left')::int = 10 and jsonb_typeof(r -> 'arrived') = 'array', '우편함이 대기 감사 수와 오늘 받을 수 있는 수를 알려 준다');
            r := public.szf_thanks_claim();
            n := n + pg_temp.szf_t_ok((r ->> 'thanks')::int = 1 and (r -> 'reward' ->> 'dat')::int = 1, '감사 수령');
            r := public.szf_mail_box();
            n := n + pg_temp.szf_t_ok((r ->> 'thanks')::int = 0 and (r ->> 'thanks_left')::int = 9, '수령 뒤: 대기 0 · 오늘 남은 9');
            -- 글을 바꿔 응답을 초기화해도 같은 사람이 감사를 또 만들지 못한다
            perform public.szf_beacon_put('m01', 4, 8);
            perform pg_temp.szf_t_as(ub);
            perform public.szf_beacon_ack((public.szf_dest_view('m01') -> 'beacons' -> 0 ->> 'id')::bigint);
            n := n + pg_temp.szf_t_ok((public.szf_dest_view('m01') -> 'beacons' -> 0 ->> 'acks')::int = 1, '바뀐 글에는 다시 응답 가능(표시)');
            perform pg_temp.szf_t_as(ua);
            n := n + pg_temp.szf_t_ok((public.szf_thanks_claim() ->> 'thanks')::int = 0, '글 바꾸기 + 응답으로 감사를 불릴 수 없다');
            -- 감사 칩: 행이 없으면 0 / 10, 하루 10개를 다 받았으면 남은 0, 날짜가 바뀌면 다시 10(쌓인 것은 그대로)
            perform pg_temp.szf_t_as(ud);
            r := public.szf_mail_box();
            n := n + pg_temp.szf_t_ok((r ->> 'thanks')::int = 0 and (r ->> 'thanks_left')::int = 10, '감사 행이 없으면 0 / 10');
            insert into public.szf_thanks (uid, pending, day, claimed_today) values (ud, 3, d0, 10);
            r := public.szf_mail_box();
            n := n + pg_temp.szf_t_ok((r ->> 'thanks')::int = 3 and (r ->> 'thanks_left')::int = 0, '오늘 10개를 다 받았으면 남은 0 (쌓인 3은 그대로)');
            update public.szf_clock set t = t0 + interval '1 day 30 minutes 1 second' where id = 1;
            r := public.szf_mail_box();
            n := n + pg_temp.szf_t_ok((r ->> 'thanks')::int = 3 and (r ->> 'thanks_left')::int = 10, '다음 날이 되면 남은 수가 다시 10');
            update public.szf_clock set t = t0 + interval '30 minutes 1 second' where id = 1;
            delete from public.szf_thanks where uid = ud;
            perform pg_temp.szf_t_as(ua);
            -- 세계 전선: A(commons) 섹터 1 · 3 에 점수, B(league) 섹터 4. 손님은 섹터 1 기준(섹터 4 지연 30분, 낮 12시라 신선)
            perform pg_temp.szf_t_as(null);
            r := public.szf_world();
            n := n + pg_temp.szf_t_ok((r -> 'secs' -> 0 -> 'blocs' -> 'commons' ->> 'people')::int = 1
                    and (r -> 'secs' -> 0 -> 'blocs' -> 'commons' ->> 'score')::numeric = 3
                    and r -> 'secs' -> 0 ->> 'owner' = 'commons' and r -> 'secs' -> 3 ->> 'owner' = 'league',
                    '세계 전선 집계');
            -- 1점만 내는 사람이 합류해도 연합 점수는 오르기만 한다(순위 가중 합: 3 + 1/√2)
            perform pg_temp.szf_t_as(uc);
            perform public.szf_pledge('commons');
            perform public.szf_clear('m01', 'clear');
            perform pg_temp.szf_t_as(null);
            r := public.szf_world();
            n := n + pg_temp.szf_t_ok((r -> 'secs' -> 0 -> 'blocs' -> 'commons' ->> 'score')::numeric = 3.707
                    and (r -> 'secs' -> 0 -> 'blocs' -> 'commons' ->> 'people')::int = 2, '점수는 순위 가중 합 — 적게 낸 사람이 깎지 않는다');
            -- 역할 전환: 실제 권한으로 불러 본다
            if v_can_role then
                perform pg_temp.szf_t_as(ub);
                v_ok := false;
                begin set local role authenticated; perform public.szf_links(); reset role; v_ok := true;
                exception when others then reset role; v_ok := false; end;
                n := n + pg_temp.szf_t_ok(v_ok, 'authenticated 는 szf_links 를 부른다');
                v_ok := false;
                begin set local role authenticated; perform public.szf_now(); reset role; v_ok := false;
                exception when insufficient_privilege then reset role; v_ok := true; when others then reset role; v_ok := false; end;
                n := n + pg_temp.szf_t_ok(v_ok, 'authenticated 는 내부 함수를 못 부른다');
                v_ok := false;
                begin set local role anon; perform public.szf_hs_offer(); reset role; v_ok := false;
                exception when insufficient_privilege then reset role; v_ok := true; when others then reset role; v_ok := false; end;
                n := n + pg_temp.szf_t_ok(v_ok, 'anon 은 악수 제안을 못 부른다');
                v_ok := false;
                begin set local role anon; perform public.szf_world(); reset role; v_ok := true;
                exception when others then reset role; v_ok := false; end;
                n := n + pg_temp.szf_t_ok(v_ok, 'anon 은 세계 전선을 읽는다');
            end if;
            -- 끊으면 날아오던 우편도 안 보인다
            perform pg_temp.szf_t_as(ua);
            perform public.szf_unlink(ub);
            perform pg_temp.szf_t_as(ub);
            r := public.szf_mail_box();
            n := n + pg_temp.szf_t_ok(jsonb_array_length(public.szf_links()) = 0 and jsonb_array_length(r -> 'arrived') = 0
                    and jsonb_array_length(r -> 'transit') = 0, '링크를 끊으면 양쪽 목록·우편함에서 사라진다');
            -- 차단: 링크·대기 우편이 그 순간 끊긴다(friendships 가 있을 때만)
            if to_regclass('public.friendships') is not null then
                begin
                    perform pg_temp.szf_t_as(ub);
                    code := public.szf_hs_offer() ->> 'code';
                    perform pg_temp.szf_t_as(uc);
                    perform public.szf_hs_accept(code);
                    perform pg_temp.szf_t_as(ub);
                    perform public.szf_mail_send(uc, 'cheer', 1, 1);
                    execute 'insert into public.friendships (user_a, user_b, requester_id, status, blocked_by) values ($1, $2, $3, ''blocked'', $3)'
                        using least(ub, uc), greatest(ub, uc), ub;
                    v_ok := true;
                exception when others then
                    v_ok := false;
                end;
                if v_ok then
                    n := n + pg_temp.szf_t_ok(not exists (select 1 from public.szf_links l where l.a = least(ub, uc) and l.b = greatest(ub, uc))
                            and not exists (select 1 from public.szf_mail m where m.opened_at is null and m.from_uid = ub and m.to_uid = uc),
                            '차단하는 순간 링크·대기 우편이 지워진다');
                    n := n + pg_temp.szf_t_err(format('select public.szf_mail_send(%L, ''cheer'', 0, 0)', uc), 'szf:blocked');
                    -- 미리 보기: 나를 차단한 사람의 코드는 없는 코드처럼(차단 사실·닉네임이 안 새고), 내가 차단한 사람의 코드는 악수처럼 szf:blocked
                    code := public.szf_hs_offer() ->> 'code';                 -- ub(차단한 쪽)의 코드
                    perform pg_temp.szf_t_as(uc);
                    code2 := public.szf_hs_offer() ->> 'code';                -- uc(차단당한 쪽)의 코드
                    r := public.szf_hs_peek(code);
                    n := n + pg_temp.szf_t_ok(r = jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad'), '미리 보기: 나를 차단한 사람의 코드는 틀린 코드와 글자까지 같은 답');
                    perform pg_temp.szf_t_as(ub);
                    n := n + pg_temp.szf_t_err(format('select public.szf_hs_peek(%L)', code2), 'szf:blocked');
                    n := n + pg_temp.szf_t_ok(jsonb_array_length(public.szf_names(array[uc])) = 0, '차단한 사이는 이름 조회에서 사라진다');
                    perform pg_temp.szf_t_as(uc);
                    n := n + pg_temp.szf_t_ok(jsonb_array_length(public.szf_names(array[ub])) = 0, '차단당한 쪽도 이름 조회에서 사라진다');
                    perform pg_temp.szf_t_as(ub);
                    execute 'delete from public.friendships where user_a = $1 and user_b = $2' using least(ub, uc), greatest(ub, uc);
                    n := n + pg_temp.szf_t_ok(jsonb_array_length(public.szf_links()) = 0, '차단을 풀어도 링크는 되살아나지 않는다');
                end if;
            end if;
            -- 연합 서약 일정: 첫 서약 · 주중 첫 변경은 바로 · 시즌 안의 둘째는 잠김 · 다음 시즌 변경은 월요일부터 · 토요일 변경도 월요일부터
            perform pg_temp.szf_t_as(ue);
            update public.szf_clock set t = to_timestamp((20458 + (s0 + 5) * 28) * 86400.0 - 32400 + 36000) where id = 1;
            r := public.szf_pledge('league');
            n := n + pg_temp.szf_t_ok(r ->> 'bloc' = 'league' and (r ->> 'changed')::boolean is false, '첫 서약');
            r := public.szf_pledge('choir');
            n := n + pg_temp.szf_t_ok(r ->> 'bloc' = 'choir' and (r ->> 'changed')::boolean and r -> 'next' = 'null'::jsonb, '주중 첫 변경은 바로');
            n := n + pg_temp.szf_t_ok(public.szf_pledge('assembly') ->> 'error' = 'bloc_locked', '같은 시즌의 둘째 변경은 잠김');
            update public.szf_clock set t = to_timestamp((20458 + (s0 + 6) * 28 + 5) * 86400.0 - 32400 + 36000) where id = 1;   -- 다음 시즌 토요일
            r := public.szf_pledge('commons');
            n := n + pg_temp.szf_t_ok(r ->> 'bloc' = 'choir' and r ->> 'next' = 'commons' and (r ->> 'eff_week')::int = public.szf_week() + 1, '토요일 변경은 다음 월요일부터');
            n := n + pg_temp.szf_t_ok(public.szf_bloc_of(ue) = 'choir', '대기 중에는 옛 연합');
            update public.szf_clock set t = to_timestamp((20458 + (s0 + 6) * 28 + 7) * 86400.0 - 32400 + 60) where id = 1;     -- 월요일 00:01
            n := n + pg_temp.szf_t_ok(public.szf_bloc_of(ue) = 'commons', '월요일이 되면 새 연합');
            -- 지정 악수: 지정된 사람만 받는다
            update public.szf_clock set t = t0 + interval '30 minutes 1 second' where id = 1;
            perform pg_temp.szf_t_as(ud);
            code := public.szf_hs_offer(uc) ->> 'code';
            v_bad := code;
            n := n + pg_temp.szf_t_ok(code ~ '^[A-Z2-9]{8}$' and (public.szf_hs_offer() ->> 'code') ~ '^[A-Z2-9]{8}$'
                    and exists (select 1 from public.szf_hs h where h.code = v_bad and h.to_uid = uc), '지정 코드와 열린 코드는 함께 산다');
            n := n + pg_temp.szf_t_err(format('select public.szf_hs_offer(%L)', ud), 'szf:hs_self');
            perform pg_temp.szf_t_as(ub);
            n := n + pg_temp.szf_t_ok(public.szf_hs_peek(code) = jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad')
                    and public.szf_hs_peek('AAAAAAAA') = public.szf_hs_peek(code), '남에게 지정된 코드는 미리 보기에서도 틀린 코드와 글자까지 같은 답 — 주인이 안 보인다');
            n := n + pg_temp.szf_t_ok(public.szf_hs_accept(code) ->> 'error' = 'hs_bad', '다른 사람에게 지정된 코드는 틀린 코드처럼');
            perform pg_temp.szf_t_as(ud);
            n := n + pg_temp.szf_t_ok((public.szf_hs_peek(code) ->> 'mine')::boolean, '내가 건넨 지정 코드는 내게 mine');
            perform pg_temp.szf_t_as(uc);
            r := public.szf_hs_peek(code);
            n := n + pg_temp.szf_t_ok((r ->> 'ok')::boolean and (r ->> 'uid')::uuid = ud and not (r ->> 'mine')::boolean, '지정된 사람에게는 주인이 보인다');
            perform pg_temp.szf_t_as(ub);
            perform pg_temp.szf_t_as(uc);
            r := public.szf_hs_accept(code);
            n := n + pg_temp.szf_t_ok((r ->> 'ok')::boolean and (r ->> 'uid')::uuid = ud, '지정된 사람은 받는다');
            -- 분당 30회(E 로 이미 시험)·시즌 마감: 다음 시즌 첫날로 가면 commons 가 2칸·league 1칸으로 이긴다
            update public.szf_clock set t = to_timestamp((20458 + (s0 + 1) * 28 + 1) * 86400.0 - 32400 + 3600) where id = 1;
            perform pg_temp.szf_t_as(ua);
            r := public.szf_season_claim(s0);
            n := n + pg_temp.szf_t_ok((r ->> 'pods')::int = 3 and (r ->> 'won')::boolean, '시즌 우승 포드 3');
            n := n + pg_temp.szf_t_err(format('select public.szf_season_claim(%s)', s0), 'szf:claimed');
            n := n + pg_temp.szf_t_err(format('select public.szf_season_claim(%s)', s0 + 1), 'szf:not_closed');
            perform pg_temp.szf_t_as(ub);
            r := public.szf_season_claim(s0);
            n := n + pg_temp.szf_t_ok((r ->> 'pods')::int = 1 and not (r ->> 'won')::boolean, '시즌 참가 포드 1');
            -- 정지된 계정(칸이 있을 때만)
            if exists (select 1 from pg_attribute where attrelid = 'public.profiles'::regclass and attname = 'banned_at' and not attisdropped) then
                perform pg_temp.szf_t_as(ud);
                code := public.szf_hs_offer() ->> 'code';
                perform pg_temp.szf_t_as(ua);
                n := n + pg_temp.szf_t_ok((public.szf_hs_peek(code) ->> 'ok')::boolean, '(정지 전) 미리 보기가 열린 코드의 주인을 보여 준다');
                update public.profiles set banned_at = now() where id = ud;
                n := n + pg_temp.szf_t_ok(public.szf_hs_peek(code) = jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad'), '정지된 사람의 코드는 미리 보기에서 없는 코드와 글자까지 같은 답');
                update public.profiles set banned_at = null where id = ud;
                perform pg_temp.szf_t_as(ud);
                code := public.szf_hs_offer() ->> 'code';
                perform pg_temp.szf_t_as(ua);
                v_bad := code;
                update public.szf_hs h set expires_at = public.szf_now() - interval '1 second' where h.code = v_bad;
                n := n + pg_temp.szf_t_ok(public.szf_hs_peek(code) = jsonb_build_object('ok', false, 'error', 'hs_bad', 'reason', 'bad'), '시간이 지난 코드는 expired 라 말하지 않고 틀린 코드와 같은 답');
                update public.profiles set banned_at = now() where id = ud;
                update public.profiles set banned_at = null where id = ud;
                update public.profiles set banned_at = now() where id = uc;
                perform pg_temp.szf_t_as(uc);
                n := n + pg_temp.szf_t_err('select public.szf_me_sync(0, 1, 0, ''{}'')', 'szf:forbidden');
            end if;
        end if;
        raise exception 'szf_selftest_done' using errcode = 'SZF01';
    exception when sqlstate 'SZF01' then
        null;
    end;
    perform set_config('szf.selftest', case when v_full then 'ok ' || n || ' checks (full)'
        else 'ok ' || n || ' checks (no fake users: ' || left(v_err, 60) || ')' end, false);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
end
$selftest$;

drop function if exists pg_temp.szf_t_ok(boolean, text);
drop function if exists pg_temp.szf_t_err(text, text);
drop function if exists pg_temp.szf_t_as(uuid);

notify pgrst, 'reload schema';
commit;

-- 확인: 한 행. selftest 가 'ok … (full)' 이고 나머지가 전부 true 여야 한다
select current_setting('szf.selftest', true) as selftest,
       current_setting('szf.selftest', true) like 'ok % (full)' as selftest_full,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname like 'szf\_%') >= 49 as funcs_ok,
       (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'szf\_%'
           and c.relname <> 'szf_keep' and c.relname not like 'szf\_siege\_%' and c.relrowsecurity) = 20 as tables_rls,
       not has_table_privilege('anon', 'public.szf_mail', 'select') and not has_function_privilege('anon', 'public.szf_mail_send(uuid,text,int,int)', 'execute') as anon_locked,
       has_function_privilege('anon', 'public.szf_world()', 'execute') as world_open;
