-- =====================================================================
-- Migration: 10분 사건부 「한 획 도둑」 도둑 게시판 (2026-12-24)
-- Apply:     Supabase SQL Editor 에 통째로 붙여 넣고 Run. 멱등(다시 돌려도 같고, 이미 쌓인 행은 남는다).
--            begin/commit 으로 감싸 끝의 자가 시험이 하나라도 틀리면 전체가 취소된다. 맨 끝 select 한 행이 확인 결과다.
-- 안내:      docs/OPERATOR_SQL_2026-12-24.md
--
-- 이 파일이 하는 일
--   * 표 ring_guest(기기 → 투숙객 번호) · ring_case(게시판의 사건 = 코드 한 줄) · ring_play(기기·사건당 결과 하나).
--     셋 다 RLS 켜고 정책 없음, anon/authenticated 직접 권한 없음. 클라이언트는 RPC 로만 쓴다.
--   * RPC 6종(SECURITY DEFINER, search_path ''): ring_put · ring_deal · ring_done · ring_mine · ring_top · ring_bad.
--     로그인 없이 쓰므로 anon 도 실행한다. 잘못된 입력은 예외가 아니라 {ok:false, err} 로 답한다.
--   * 기기 값(p_me)은 그 기기만 아는 비밀 값이다. 어떤 답에도 남의 기기 값은 들어가지 않는다 — 밖에 보이는 것은 투숙객 번호뿐.
--   * 이름·IP·브라우저 정보 같은 개인정보는 저장하지 않는다. 자유 입력 글자도 없다(사건 코드는 영숫자·_·- 만).
--   * 다른 마이그레이션에 기대지 않는다. 필요한 것은 모두 여기서 만든다.
--
-- 규칙
--   * 올리기: 코드 20~60자. 같은 기기의 같은 코드는 같은 id 로 ok, 남의 코드는 dup. 새 사건은 기기당 24시간 30건,
--     전체 24시간 3000건(full).
--   * 결과: 기기·사건당 한 번. 잃은 시간 = min(600000, ms + 60000*헛다리*(헛다리+1)/2), 못 풀면 600000.
--     사건과 만든 사람의 '훔친 시간'에 더한다. 기기당 24시간 300건(full).
--   * 읽지 못한 사건(ring_bad): 기기당 한 번 센다. 푼 사람이 하나도 없이 3대가 알리면 숨긴다.
--   * 청소: 올리기 호출의 약 1% 에서. 120일 지났고 60일 동안 아무도 안 푼 사건을 지우고, 결과 행은 최근 50만 개만 남긴다.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. 표
-- ---------------------------------------------------------------------
create sequence if not exists public.ring_guest_no start with 1001;

create table if not exists public.ring_guest (
    device   uuid        primary key,
    no       int         not null unique default nextval('public.ring_guest_no'),
    stole    bigint      not null default 0,
    made     int         not null default 0,
    first_at timestamptz not null default now(),
    last_at  timestamptz not null default now()
);

create table if not exists public.ring_case (
    id      bigint      generated always as identity primary key,
    code    text        not null unique check (code ~ '^[0-9A-Za-z_-]{20,60}$'),
    maker   uuid        not null references public.ring_guest (device) on delete cascade,
    made_at timestamptz not null default now(),
    last_at timestamptz,                               -- 마지막으로 누가 푼 때(청소 기준)
    plays   int         not null default 0,
    solved  int         not null default 0,
    lost    bigint      not null default 0,            -- 잃은 시간의 합(ms)
    bad     int         not null default 0,            -- 읽지 못했다고 알린 기기 수
    hidden  boolean     not null default false
);
create index if not exists ring_case_maker_idx on public.ring_case (maker, made_at desc);
create index if not exists ring_case_made_idx  on public.ring_case (made_at);
create index if not exists ring_case_hard_idx  on public.ring_case ((lost / plays) desc) where plays >= 3 and not hidden;

-- ok = null 인 행은 '읽지 못함' 표시다. 푼 횟수 어디에도 세지 않는다.
create table if not exists public.ring_play (
    case_id bigint      not null references public.ring_case (id) on delete cascade,
    device  uuid        not null,
    ms      int         not null default 0,
    miss    int         not null default 0,
    lost    int         not null default 0,
    ok      boolean,
    at      timestamptz not null default now(),
    primary key (case_id, device)
);
create index if not exists ring_play_device_idx on public.ring_play (device, at);
create index if not exists ring_play_at_idx     on public.ring_play (at);

alter table public.ring_guest enable row level security;
alter table public.ring_case  enable row level security;
alter table public.ring_play  enable row level security;
revoke all on table public.ring_guest, public.ring_case, public.ring_play from public, anon, authenticated;
revoke all on sequence public.ring_guest_no, public.ring_case_id_seq from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. 내부 함수
-- ---------------------------------------------------------------------
-- 청소. p_keep = 남길 결과 행 수(시험에서만 줄여 부른다).
create or replace function public._ring_clean(p_keep int default 500000)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
    delete from public.ring_case c
     where c.made_at < now() - interval '120 days'
       and (c.last_at is null or c.last_at < now() - interval '60 days');
    delete from public.ring_play p
     where p.at <= (select q.at from public.ring_play q order by q.at desc offset p_keep limit 1);
end $$;

-- ---------------------------------------------------------------------
-- 3. RPC
-- ---------------------------------------------------------------------
create or replace function public.ring_put(p_me uuid, p_code text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_id bigint; v_maker uuid; v_no int; v_cnt int;
begin
    if p_me is null or p_code is null or p_code !~ '^[0-9A-Za-z_-]{20,60}$' then
        return jsonb_build_object('ok', false, 'err', 'bad');
    end if;
    -- 올리기는 한 줄로 세운다: 한도·중복 검사와 번호 발급이 겹치지 않게.
    perform pg_advisory_xact_lock(hashtext('public.ring_put'));
    select c.id, c.maker into v_id, v_maker from public.ring_case c where c.code = p_code;
    if found then
        if v_maker <> p_me then return jsonb_build_object('ok', false, 'err', 'dup'); end if;
        select g.no into v_no from public.ring_guest g where g.device = p_me;
        return jsonb_build_object('ok', true, 'id', v_id, 'no', v_no);
    end if;
    select count(*) into v_cnt from public.ring_case c where c.maker = p_me and c.made_at > now() - interval '24 hours';
    if v_cnt >= 30 then return jsonb_build_object('ok', false, 'err', 'full'); end if;
    select count(*) into v_cnt from public.ring_case c where c.made_at > now() - interval '24 hours';
    if v_cnt >= 3000 then return jsonb_build_object('ok', false, 'err', 'full'); end if;

    -- 청소는 손님 행을 잠그기 전에 한다(결과 저장과 잠금 순서가 엇갈리지 않게).
    if random() < 0.01 then perform public._ring_clean(); end if;

    -- insert … on conflict 를 쓰면 있는 손님도 번호를 하나씩 태우므로 먼저 고쳐 본다.
    update public.ring_guest g set made = g.made + 1, last_at = now() where g.device = p_me returning g.no into v_no;
    if not found then
        insert into public.ring_guest (device, made) values (p_me, 1) returning no into v_no;
    end if;
    insert into public.ring_case (code, maker) values (p_code, p_me) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'no', v_no);
end $$;

-- 안 풀어 본 남의 사건 p_n 건. 절반은 최근 21일 가운데 덜 풀린 것, 나머지는 평균 잃은 시간이 긴 60건 가운데 무작위.
-- 한쪽이 모자라면 다른 쪽이 채운다. 아무것도 쓰지 않는다.
create or replace function public.ring_deal(p_me uuid, p_n int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_n int := greatest(1, least(8, coalesce(p_n, 1))); v_fresh bigint[]; v_ids bigint[]; v jsonb;
begin
    if p_me is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;

    select coalesce(array_agg(x.id), '{}') into v_fresh from (
        select c.id from public.ring_case c
         where not c.hidden and c.made_at > now() - interval '21 days' and c.maker <> p_me
           and not exists (select 1 from public.ring_play p where p.case_id = c.id and p.device = p_me)
         order by c.plays, random()
         limit v_n) x;
    v_ids := v_fresh[1:(v_n + 1) / 2];

    select v_ids || coalesce(array_agg(y.id), '{}') into v_ids from (
        select t.id from (
            select c.id from public.ring_case c
             where c.plays >= 3 and not c.hidden and c.maker <> p_me
               and not exists (select 1 from public.ring_play p where p.case_id = c.id and p.device = p_me)
             order by (c.lost / c.plays) desc
             limit 60) t
         where t.id <> all (v_ids)
         order by random()
         limit v_n - cardinality(v_ids)) y;

    select v_ids || coalesce(array_agg(z.id), '{}') into v_ids from (
        select f.id from unnest(v_fresh) as f(id)
         where f.id <> all (v_ids)
         limit v_n - cardinality(v_ids)) z;

    select coalesce(jsonb_agg(jsonb_build_object(
               'id', c.id, 'code', c.code, 'no', g.no, 'plays', c.plays,
               'avg', case when c.plays > 0 then round(c.lost::numeric / c.plays)::bigint end)
             order by random()), '[]'::jsonb)
      into v
      from public.ring_case c join public.ring_guest g on g.device = c.maker
     where c.id = any (v_ids);
    return jsonb_build_object('ok', true, 'cases', v);
end $$;

create or replace function public.ring_done(p_me uuid, p_case bigint, p_ms int, p_miss int, p_ok boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    c public.ring_case%rowtype; v_ms int; v_miss int; v_lost int; v_first boolean := false;
    v_prev public.ring_play%rowtype; v_had boolean; v_cnt int; v_others int; v_slower int;
begin
    if p_me is null or p_case is null or p_ms is null or p_miss is null or p_ok is null then
        return jsonb_build_object('ok', false, 'err', 'bad');
    end if;
    select * into c from public.ring_case x where x.id = p_case for update;   -- 같은 사건의 결과는 한 줄로
    if not found or c.hidden then return jsonb_build_object('ok', false, 'err', 'gone'); end if;
    if c.maker = p_me then return jsonb_build_object('ok', false, 'err', 'own'); end if;

    select * into v_prev from public.ring_play p where p.case_id = p_case and p.device = p_me;
    v_had := found;
    if v_had and v_prev.ok is not null then
        v_lost := v_prev.lost;
    else
        select count(*) into v_cnt from public.ring_play p
         where p.device = p_me and p.at > now() - interval '24 hours' and p.ok is not null;
        if v_cnt >= 300 then return jsonb_build_object('ok', false, 'err', 'full'); end if;

        v_ms := greatest(0, least(3600000, p_ms));
        v_miss := greatest(0, least(20, p_miss));
        v_lost := case when p_ok then least(600000, v_ms + 60000 * v_miss * (v_miss + 1) / 2) else 600000 end;
        -- '읽지 못함'으로 알렸던 기기가 결국 풀었으면 그 표시를 결과로 바꾼다.
        insert into public.ring_play (case_id, device, ms, miss, lost, ok)
        values (p_case, p_me, v_ms, v_miss, v_lost, p_ok)
        on conflict (case_id, device) do update
            set ms = excluded.ms, miss = excluded.miss, lost = excluded.lost, ok = excluded.ok, at = now();
        update public.ring_case x
           set plays = x.plays + 1, solved = x.solved + p_ok::int, lost = x.lost + v_lost, last_at = now(),
               bad = x.bad - v_had::int
         where x.id = p_case
        returning * into c;
        update public.ring_guest g set stole = g.stole + v_lost where g.device = c.maker;
        -- 푼 사람의 손님 행은 건드리지 않는다. 손님 행을 둘 잠그면, 두 사람이 서로의 사건을 동시에 끝낼 때 교착(deadlock)이 난다.
        v_first := true;
    end if;

    select count(*), count(*) filter (where p.lost > v_lost) into v_others, v_slower
      from public.ring_play p where p.case_id = p_case and p.ok and p.device <> p_me;
    return jsonb_build_object('ok', true, 'first', v_first, 'plays', c.plays,
        'avg', case when c.plays > 0 then round(c.lost::numeric / c.plays)::bigint end,
        'faster', case when v_others > 0 then round(100.0 * v_slower / v_others)::int end);
end $$;

create or replace function public.ring_mine(p_me uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare g public.ring_guest%rowtype; v jsonb; v_plays bigint;
begin
    if p_me is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
    select * into g from public.ring_guest x where x.device = p_me;
    if not found then
        return jsonb_build_object('ok', true, 'no', null, 'stole', 0, 'made', 0, 'plays', 0, 'cases', '[]'::jsonb);
    end if;
    select coalesce(sum(c.plays), 0) into v_plays from public.ring_case c where c.maker = p_me;
    select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'code', t.code, 'plays', t.plays,
               'avg', case when t.plays > 0 then round(t.lost::numeric / t.plays)::bigint end,
               'at', floor(extract(epoch from t.made_at))::bigint)
             order by t.made_at desc, t.id desc), '[]'::jsonb)
      into v
      from (select * from public.ring_case c where c.maker = p_me order by c.made_at desc, c.id desc limit 20) t;
    return jsonb_build_object('ok', true, 'no', g.no, 'stole', g.stole, 'made', g.made, 'plays', v_plays, 'cases', v);
end $$;

-- 지난 7일. thieves = 만든 사람별(결과 5건 이상 · 서로 다른 기기 3대 이상) 평균 잃은 시간이 긴 10명.
-- cases = 그 7일에 올라온 사건 수(thieves 안의 cases 는 그 기간에 풀린 그 사람의 사건 수). 숨긴 사건은 뺀다.
create or replace function public.ring_top()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_cases int; v_plays bigint; v_stolen bigint; v_since timestamptz := now() - interval '7 days';
begin
    select coalesce(jsonb_agg(jsonb_build_object('no', t.no, 'avg', t.avg, 'plays', t.plays, 'cases', t.cases)
             order by t.avg desc, t.plays desc, t.no), '[]'::jsonb)
      into v
      from (select g.no, round(avg(p.lost))::bigint as avg, count(*) as plays, count(distinct c.id) as cases
              from public.ring_play p
              join public.ring_case c on c.id = p.case_id
              join public.ring_guest g on g.device = c.maker
             where p.at > v_since and p.ok is not null and not c.hidden
             group by g.no
            having count(*) >= 5 and count(distinct p.device) >= 3
             order by 2 desc, 3 desc, 1
             limit 10) t;
    select count(*), coalesce(sum(p.lost), 0) into v_plays, v_stolen
      from public.ring_play p join public.ring_case c on c.id = p.case_id
     where p.at > v_since and p.ok is not null and not c.hidden;
    select count(*) into v_cases from public.ring_case c where c.made_at > v_since and not c.hidden;
    return jsonb_build_object('ok', true, 'thieves', v, 'cases', v_cases, 'plays', v_plays, 'stolen', v_stolen);
end $$;

create or replace function public.ring_bad(p_me uuid, p_case bigint)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_maker uuid; v_cnt int;
begin
    if p_me is null or p_case is null then return jsonb_build_object('ok', false, 'err', 'bad'); end if;
    select c.maker into v_maker from public.ring_case c where c.id = p_case for update;
    if not found or v_maker = p_me then return jsonb_build_object('ok', true); end if;
    -- 알림도 결과 행을 하나 쓰므로 같은 한도(24시간 300행)를 넘으면 조용히 버린다.
    select count(*) into v_cnt from public.ring_play p where p.device = p_me and p.at > now() - interval '24 hours';
    if v_cnt >= 300 then return jsonb_build_object('ok', true); end if;
    insert into public.ring_play (case_id, device) values (p_case, p_me) on conflict (case_id, device) do nothing;
    if found then
        update public.ring_case c
           set bad = c.bad + 1, hidden = c.hidden or (c.bad + 1 >= 3 and c.solved = 0)
         where c.id = p_case;
    end if;
    return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- 4. 권한 — Supabase 는 public 스키마의 새 함수에 anon·authenticated 실행 권한을 기본으로 준다. 전부 걷고 다시 준다.
-- ---------------------------------------------------------------------
revoke all on function public._ring_clean(int), public.ring_put(uuid, text), public.ring_deal(uuid, int),
    public.ring_done(uuid, bigint, int, int, boolean), public.ring_mine(uuid), public.ring_top(),
    public.ring_bad(uuid, bigint)
    from public, anon, authenticated;
grant execute on function public.ring_put(uuid, text), public.ring_deal(uuid, int),
    public.ring_done(uuid, bigint, int, int, boolean), public.ring_mine(uuid), public.ring_top(),
    public.ring_bad(uuid, bigint)
    to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. 자가 시험 — 가짜 기기 몇 대로 RPC 6종을 실제로 부른다. 시험에서 만들고 바꾼 행은 하위 트랜잭션을 되돌려 전부 사라진다.
--    하나라도 틀리면 예외 → 파일 전체가 취소된다.
-- ---------------------------------------------------------------------
create or replace function pg_temp.ring_ok(p_cond boolean, p_msg text) returns int language plpgsql as $$
begin
    if p_cond is not true then raise exception 'ring 자가 시험 실패: %', p_msg; end if;
    return 1;
end $$;

do $selftest$
declare
    n int := 0; r jsonb;
    ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ud uuid := gen_random_uuid();
    code1 text := 'selftest-' || replace(gen_random_uuid()::text, '-', '');
    code2 text := 'selftest-' || replace(gen_random_uuid()::text, '-', '');
    id1 bigint; id2 bigint; no_a int;
begin
    begin
        -- 이미 있는 행이 결과를 흔들지 않게 잠깐 치운다(아래에서 통째로 되돌린다).
        update public.ring_case set hidden = true, made_at = made_at - interval '30 days' where id > 0;

        n := n + pg_temp.ring_ok(public.ring_put(ua, 'short') ->> 'err' = 'bad', '짧은 코드 = bad');
        n := n + pg_temp.ring_ok(public.ring_put(null, code1) ->> 'err' = 'bad', '기기 없음 = bad');
        r := public.ring_put(ua, code1); id1 := (r ->> 'id')::bigint; no_a := (r ->> 'no')::int;
        n := n + pg_temp.ring_ok((r ->> 'ok')::boolean and id1 is not null and no_a >= 1001, '올리기 ' || r::text);
        r := public.ring_put(ua, code1);
        n := n + pg_temp.ring_ok((r ->> 'id')::bigint = id1 and (r ->> 'no')::int = no_a, '같은 코드 다시 = 같은 id');
        n := n + pg_temp.ring_ok(public.ring_put(ub, code1) ->> 'err' = 'dup', '남의 코드 = dup');
        id2 := (public.ring_put(ua, code2) ->> 'id')::bigint;

        r := public.ring_deal(ub, 8);
        n := n + pg_temp.ring_ok(jsonb_array_length(r -> 'cases') = 2 and (r -> 'cases' -> 0 ->> 'no')::int = no_a
            and r -> 'cases' -> 0 -> 'avg' = 'null'::jsonb, '나눠 주기 ' || r::text);
        n := n + pg_temp.ring_ok(position(ua::text in r::text) = 0, '답에 남의 기기 값 없음');
        n := n + pg_temp.ring_ok(jsonb_array_length(public.ring_deal(ua, 8) -> 'cases') = 0, '내 사건은 안 준다');

        n := n + pg_temp.ring_ok(public.ring_done(ua, id1, 1000, 0, true) ->> 'err' = 'own', '내 사건 = own');
        n := n + pg_temp.ring_ok(public.ring_done(ub, -1, 1000, 0, true) ->> 'err' = 'gone', '없는 사건 = gone');
        n := n + pg_temp.ring_ok(public.ring_done(ub, id1, null, 0, true) ->> 'err' = 'bad', '빈 값 = bad');
        r := public.ring_done(ub, id1, 100000, 1, true);
        n := n + pg_temp.ring_ok((r ->> 'first')::boolean and (r ->> 'plays')::int = 1 and (r ->> 'avg')::int = 160000
            and r -> 'faster' = 'null'::jsonb, '첫 결과 ' || r::text);
        r := public.ring_done(ub, id1, 1, 0, true);
        n := n + pg_temp.ring_ok(not (r ->> 'first')::boolean and (r ->> 'avg')::int = 160000, '두 번째는 안 바뀜');
        r := public.ring_done(uc, id1, 90000, 0, true);
        n := n + pg_temp.ring_ok((r ->> 'faster')::int = 100, '더 빨랐다 = 100');
        r := public.ring_done(ud, id1, 5000, 0, false);
        n := n + pg_temp.ring_ok((r ->> 'faster')::int = 0 and (r ->> 'plays')::int = 3, '못 풀면 600000 ' || r::text);
        perform public.ring_done(ub, id2, 100000, 0, true);
        perform public.ring_done(uc, id2, 100000, 0, true);

        r := public.ring_mine(ua);
        n := n + pg_temp.ring_ok((r ->> 'no')::int = no_a and (r ->> 'made')::int = 2 and (r ->> 'plays')::int = 5
            and (r ->> 'stole')::int = 1050000 and jsonb_array_length(r -> 'cases') = 2, '내 것 ' || r::text);
        n := n + pg_temp.ring_ok(public.ring_mine(gen_random_uuid()) -> 'no' = 'null'::jsonb, '모르는 기기 = no null');

        r := public.ring_top();
        n := n + pg_temp.ring_ok(jsonb_array_length(r -> 'thieves') = 1 and (r -> 'thieves' -> 0 ->> 'no')::int = no_a
            and (r -> 'thieves' -> 0 ->> 'avg')::int = 210000 and (r ->> 'plays')::int = 5 and (r ->> 'cases')::int = 2
            and (r ->> 'stolen')::int = 1050000, '순위 ' || r::text);

        id2 := (public.ring_put(ua, code2 || 'x') ->> 'id')::bigint;
        n := n + pg_temp.ring_ok((public.ring_bad(ub, id2) ->> 'ok')::boolean, '읽지 못함');
        perform public.ring_bad(ub, id2);
        perform public.ring_bad(uc, id2);
        n := n + pg_temp.ring_ok(not (select hidden from public.ring_case where id = id2), '2대는 아직 보인다');
        perform public.ring_bad(ud, id2);
        n := n + pg_temp.ring_ok((select hidden and plays = 0 from public.ring_case where id = id2), '3대면 숨김');

        update public.ring_case set made_at = now() - interval '121 days', last_at = null where id = id1;
        perform public._ring_clean();
        n := n + pg_temp.ring_ok(not exists (select 1 from public.ring_case where id = id1)
            and not exists (select 1 from public.ring_play where case_id = id1), '오래된 사건 청소');

        raise exception 'ring_selftest_done' using errcode = 'RG001';
    exception when sqlstate 'RG001' then
        null;
    end;

    n := n + pg_temp.ring_ok(not has_table_privilege('anon', 'public.ring_guest', 'select')
        and not has_table_privilege('anon', 'public.ring_case', 'select')
        and not has_table_privilege('anon', 'public.ring_play', 'insert')
        and not has_table_privilege('authenticated', 'public.ring_guest', 'select'), '표 직접 권한 없음');
    n := n + pg_temp.ring_ok(has_function_privilege('anon', 'public.ring_put(uuid,text)', 'execute')
        and has_function_privilege('anon', 'public.ring_done(uuid,bigint,int,int,boolean)', 'execute')
        and not has_function_privilege('anon', 'public._ring_clean(int)', 'execute'), '함수 권한');

    -- 되돌려도 번호 발급기는 되감기지 않는다. 손님이 아직 없으면 1001 부터 다시.
    if not exists (select 1 from public.ring_guest) then perform setval('public.ring_guest_no', 1001, false); end if;
    perform set_config('ring.selftest', 'ok ' || n || ' checks', false);
end
$selftest$;

drop function if exists pg_temp.ring_ok(boolean, text);

notify pgrst, 'reload schema';
commit;

-- 확인: 한 행. selftest 가 'ok … checks' 이고 나머지가 전부 true 여야 한다
select current_setting('ring.selftest', true) as selftest,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('ring_put', 'ring_deal', 'ring_done', 'ring_mine', 'ring_top', 'ring_bad')) = 6 as funcs_ok,
       (select bool_and(relrowsecurity) from pg_class
         where oid in ('public.ring_guest'::regclass, 'public.ring_case'::regclass, 'public.ring_play'::regclass)) as tables_rls,
       not has_table_privilege('anon', 'public.ring_case', 'select') as tables_locked,
       has_function_privilege('anon', 'public.ring_top()', 'execute') as anon_open;
