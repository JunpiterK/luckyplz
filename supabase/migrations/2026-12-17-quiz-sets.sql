-- =====================================================================
-- Migration: 라이브 퀴즈 '내 퀴즈' — 로그인 사용자가 직접 만든 문제 세트 (2026-12-17)
-- Apply:     Supabase SQL Editor 에 통째로 붙여 넣고 Run. 멱등(다시 돌려도 같다).
--            begin/commit 으로 감싸 끝의 자가 시험이 하나라도 틀리면 전체가 취소된다. 맨 끝 select 한 행이 확인 결과다.
-- 안내:      docs/OPERATOR_SQL_2026-12-17.md
--
-- 운영자 요청: 로그인한 사람이 원하면 조직·친구·퀴즈 대상자를 상대로 문제를 직접 만들고 정답을 정해 라이브 퀴즈를 연다.
--
-- 이 파일이 하는 일
--   * 표 qlive_sets(세트 한 개 = 한 행, 문제는 jsonb 배열) · qlive_set_rate(저장 한도). 둘 다 RLS 켜고 정책 없음,
--     anon/authenticated 직접 권한 없음. 클라이언트는 RPC 로만 — 카카오 인앱 브라우저의 RLS 직접 SELECT 무음 실패 때문.
--   * RPC 5종(SECURITY DEFINER, search_path ''): qset_list · qset_get · qset_save · qset_delete · qset_used.
--     authenticated 만 실행할 수 있고 계정은 auth.uid() 로만 정한다(인자로 받은 id 는 '어느 세트'일 뿐 '누구'가 아니다).
--   * 방(qlive_rooms)과 진행 엔진(qlive_*)은 건드리지 않는다. 방을 열 때 진행자 브라우저가 세트를 읽어 기존 qlive_create 에
--     문제를 넘긴다 → 이 SQL 을 적용하기 전에도 퀴즈의 나머지(행사·주제별·혼자 풀기)는 그대로 돈다.
--
-- 문제 한 개 = {"q": 질문, "o": [보기 2~4개], "c": 정답 번호(0부터), "h": 해설(없으면 키 없음), "t": "ox"(O/X 문제만)}
--   질문 1~240자(qlive_create 한도와 같다, 줄바꿈은 빈 줄 하나까지) · 보기 1~80자·서로 달라야 한다(대소문자·전각 무시)
--   해설 0~240자 · 세트당 0~60문제(방 한도와 같다 — 빈 세트는 저장되지만 방은 못 연다) · 제목 1~60자
--   계정당 세트 50개 · 쓰기 계열(save·delete·used) 호출 계정당 분당 40회
--   저장 크기(문제 배열의 JSON 글자 수) 56,000 이하 — qlive_create 의 60,000 한도에 방 쪽이 덧붙이는 키 몫을 남긴다
--
-- 저장 규칙(qset_save)
--   * 세트 id 는 클라이언트가 정한다(uuid). 처음 저장은 base_rev 0. 그 뒤엔 마지막으로 받은 rev 를 보내고,
--     서버 rev 와 다르면 {ok:false, err:'stale', rev} — 다른 기기의 저장을 조용히 덮지 않는다.
--   * 저장하려는 내용이 서버와 글자까지 같으면 rev 와 무관하게 ok — 응답을 못 받고 다시 보낸 저장이 '충돌'이 되지 않는다.
--   * base_rev > 0 인데 행이 없으면 'gone'(다른 기기에서 지웠다). 남의 세트 id 도 똑같이 'gone' — 읽기·지우기·사용도 없는 id 와
--     같은 답이라 있는지 드러나지 않는다. 단 base_rev 0(새로 만들기)에 남의 id 를 주면 만들 수 없으니 'not_found' — 피할 수 없는
--     충돌이지만 id 가 무작위 uuid 라 맞혀 볼 수 없다.
--   * 오류는 예외가 아니라 {ok:false, err, …} 로 돌려준다. 예외로 끝나면 같은 트랜잭션의 한도 계수가 되돌아가 셀 수 없기 때문.
--     err: login · banned · rate · bad_title · bad_count · bad_q(i·why) · too_large · limit · stale(rev) · gone · not_found
--     why: shape · text · opts · opt · dup · correct · hint · type
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. 표
-- ---------------------------------------------------------------------
create table if not exists public.qlive_sets (
    id         uuid        primary key,
    owner      uuid        not null references auth.users (id) on delete cascade,
    title      text        not null check (char_length(title) between 1 and 60),
    questions  jsonb       not null default '[]'::jsonb check (jsonb_typeof(questions) = 'array'),
    n          int         not null default 0 check (n between 0 and 60),
    rev        int         not null default 1 check (rev >= 1),
    plays      int         not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    used_at    timestamptz
);
create index if not exists qlive_sets_owner_idx on public.qlive_sets (owner, updated_at desc);

-- 쓰기 한도: 계정당 1분 창의 호출 수. 행 잠금이 같은 계정의 쓰기를 한 줄로 세우는 구실도 한다(세트 수 한도의 경쟁 방지).
create table if not exists public.qlive_set_rate (
    owner uuid        primary key references auth.users (id) on delete cascade,
    win   timestamptz not null,
    cnt   int         not null default 0
);

alter table public.qlive_sets     enable row level security;
alter table public.qlive_set_rate enable row level security;
revoke all on table public.qlive_sets, public.qlive_set_rate from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. 내부 함수
-- ---------------------------------------------------------------------
-- 글자 정리: 제어 문자 제거, 탭→공백. 한 줄 = 모든 공백을 한 칸으로. 여러 줄 = 줄 안의 공백만 줄이고 빈 줄은 하나까지.
create or replace function public._qset_txt(p text, p_multi boolean default false)
returns text language plpgsql immutable set search_path = '' as $$
declare s text := coalesce(p, '');
begin
    s := replace(replace(replace(s, E'\r\n', E'\n'), E'\r', E'\n'), E'\t', ' ');
    s := regexp_replace(s, E'[\\x01-\\x08\\x0b-\\x1f\\x7f\\u200b\\u2028\\u2029\\ufeff]', '', 'g');
    if p_multi then
        s := regexp_replace(s, E'[ \\u00a0\\u3000]+', ' ', 'g');
        s := regexp_replace(s, E' *\\n *', E'\n', 'g');
        s := regexp_replace(s, E'\\n{3,}', E'\n\n', 'g');
        return btrim(s, E' \n');
    end if;
    return btrim(regexp_replace(s, E'[\\s\\u00a0\\u3000]+', ' ', 'g'));
end $$;

-- 문제 배열 검사 + 정리. {ok:true, qs:[…]} 또는 {ok:false, err, i, why}
create or replace function public._qset_norm(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
    res jsonb := '[]'::jsonb; x jsonb; v text; q text; h text; c int; i int; j int; k int;
    opts text[]; keys text[]; is_ox boolean;
begin
    if p is null or jsonb_typeof(p) <> 'array' then return jsonb_build_object('ok', false, 'err', 'bad_count'); end if;
    if jsonb_array_length(p) > 60 then return jsonb_build_object('ok', false, 'err', 'bad_count'); end if;
    for i in 0 .. jsonb_array_length(p) - 1 loop
        x := p -> i;
        if jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'q') is distinct from 'string'
           or jsonb_typeof(x -> 'o') is distinct from 'array' then
            return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'shape');
        end if;
        q := public._qset_txt(x ->> 'q', true);
        if char_length(q) not between 1 and 240 then return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'text'); end if;
        if x ? 't' and jsonb_typeof(x -> 't') <> 'null' and (x ->> 't') is distinct from 'ox' then
            return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'type');
        end if;
        is_ox := (x ->> 't') = 'ox';
        if jsonb_array_length(x -> 'o') not between 2 and 4 or (is_ox and jsonb_array_length(x -> 'o') <> 2) then
            return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'opts');
        end if;
        opts := array[]::text[]; keys := array[]::text[];
        for j in 0 .. jsonb_array_length(x -> 'o') - 1 loop
            if jsonb_typeof(x -> 'o' -> j) <> 'string' then return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'opt'); end if;
            v := public._qset_txt(x -> 'o' ->> j, false);
            if char_length(v) not between 1 and 80 then return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'opt'); end if;
            if lower(normalize(v, NFKC)) = any(keys) then return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'dup'); end if;
            opts := opts || v; keys := keys || lower(normalize(v, NFKC));
        end loop;
        if jsonb_typeof(x -> 'c') is distinct from 'number' or (x ->> 'c') !~ '^[0-9]{1,2}$' then
            return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'correct');
        end if;
        c := (x ->> 'c')::int;
        if c >= cardinality(opts) then return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'correct'); end if;
        if x ? 'h' and jsonb_typeof(x -> 'h') not in ('string', 'null') then
            return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'hint');
        end if;
        h := public._qset_txt(x ->> 'h', false);
        if char_length(h) > 240 then return jsonb_build_object('ok', false, 'err', 'bad_q', 'i', i, 'why', 'hint'); end if;
        res := res || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
            'q', q, 'o', to_jsonb(opts), 'c', c,
            'h', nullif(h, ''),
            't', case when is_ox then 'ox' end)));
    end loop;
    if length(res::text) > 56000 then return jsonb_build_object('ok', false, 'err', 'too_large'); end if;
    return jsonb_build_object('ok', true, 'qs', res);
end $$;

-- 호출한 계정. 없으면 null. 정지된 계정이면 'banned' 를 돌려줄 수 있게 따로 본다(is_active 가 없는 DB 면 통과).
create or replace function public._qset_banned()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v boolean := true;
begin
    if to_regprocedure('public.is_active()') is null then return false; end if;
    execute 'select public.is_active()' into v;
    return v is false;
end $$;

-- 쓰기 한도(분당 40). true = 넘었다. 같은 트랜잭션에서 계정 행을 잠근다.
create or replace function public._qset_rate(p_owner uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare k int; w timestamptz := date_trunc('minute', now());
begin
    insert into public.qlive_set_rate as r (owner, win, cnt) values (p_owner, w, 1)
    on conflict (owner) do update
        set cnt = case when r.win = excluded.win then r.cnt + 1 else 1 end, win = excluded.win
    returning cnt into k;
    return k > 40;
end $$;

-- ---------------------------------------------------------------------
-- 3. RPC
-- ---------------------------------------------------------------------
-- 내 세트 목록(문제 본문 없이 — 첫 문제 앞 80자만). 최근에 고치거나 쓴 순.
create or replace function public.qset_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); v jsonb;
begin
    if me is null then return jsonb_build_object('ok', false, 'err', 'login'); end if;
    select coalesce(jsonb_agg(jsonb_build_object(
               'id', s.id, 'title', s.title, 'n', s.n, 'rev', s.rev, 'plays', s.plays,
               'upd', floor(extract(epoch from s.updated_at) * 1000)::bigint,
               'used', case when s.used_at is null then null else floor(extract(epoch from s.used_at) * 1000)::bigint end,
               'first', left(s.questions -> 0 ->> 'q', 80))
             order by greatest(s.updated_at, coalesce(s.used_at, s.updated_at)) desc, s.id), '[]'::jsonb)
      into v from public.qlive_sets s where s.owner = me;
    return jsonb_build_object('ok', true, 'sets', v, 'max', 50);
end $$;

create or replace function public.qset_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid(); s public.qlive_sets%rowtype;
begin
    if me is null then return jsonb_build_object('ok', false, 'err', 'login'); end if;
    select * into s from public.qlive_sets where id = p_id and owner = me;
    if not found then return jsonb_build_object('ok', false, 'err', 'not_found'); end if;
    return jsonb_build_object('ok', true, 'set', jsonb_build_object(
        'id', s.id, 'title', s.title, 'questions', s.questions, 'n', s.n, 'rev', s.rev, 'plays', s.plays,
        'upd', floor(extract(epoch from s.updated_at) * 1000)::bigint));
end $$;

create or replace function public.qset_save(p_id uuid, p_base_rev int, p_title text, p_questions jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
    me uuid := auth.uid(); v_title text; nrm jsonb; qs jsonb; v_n int; s public.qlive_sets%rowtype; cnt int; tries int := 0;
begin
    if me is null then return jsonb_build_object('ok', false, 'err', 'login'); end if;
    if public._qset_banned() then return jsonb_build_object('ok', false, 'err', 'banned'); end if;
    if p_id is null or p_base_rev is null or p_base_rev < 0 then return jsonb_build_object('ok', false, 'err', 'not_found'); end if;
    if public._qset_rate(me) then return jsonb_build_object('ok', false, 'err', 'rate'); end if;
    v_title := public._qset_txt(p_title, false);
    if char_length(v_title) not between 1 and 60 then return jsonb_build_object('ok', false, 'err', 'bad_title'); end if;
    nrm := public._qset_norm(p_questions);
    if not (nrm ->> 'ok')::boolean then return nrm; end if;
    qs := nrm -> 'qs'; v_n := jsonb_array_length(qs);

    loop
        tries := tries + 1;
        select * into s from public.qlive_sets where id = p_id for update;
        if found then
            if s.owner <> me then   -- 남의 세트: 없는 id 와 같은 답(위 머리말)
                return jsonb_build_object('ok', false, 'err', case when p_base_rev > 0 then 'gone' else 'not_found' end);
            end if;
            if s.title = v_title and s.questions = qs then
                return jsonb_build_object('ok', true, 'id', s.id, 'rev', s.rev, 'n', s.n, 'same', true,
                    'upd', floor(extract(epoch from s.updated_at) * 1000)::bigint);
            end if;
            if s.rev <> p_base_rev then return jsonb_build_object('ok', false, 'err', 'stale', 'rev', s.rev); end if;
            update public.qlive_sets set title = v_title, questions = qs, n = v_n, rev = rev + 1, updated_at = now()
             where id = p_id returning * into s;
            return jsonb_build_object('ok', true, 'id', s.id, 'rev', s.rev, 'n', s.n,
                'upd', floor(extract(epoch from s.updated_at) * 1000)::bigint);
        end if;
        if p_base_rev > 0 then return jsonb_build_object('ok', false, 'err', 'gone'); end if;
        select count(*) into cnt from public.qlive_sets where owner = me;
        if cnt >= 50 then return jsonb_build_object('ok', false, 'err', 'limit', 'max', 50); end if;
        insert into public.qlive_sets (id, owner, title, questions, n, rev)
        values (p_id, me, v_title, qs, v_n, 1)
        on conflict (id) do nothing
        returning * into s;
        if found then
            return jsonb_build_object('ok', true, 'id', s.id, 'rev', s.rev, 'n', s.n,
                'upd', floor(extract(epoch from s.updated_at) * 1000)::bigint);
        end if;
        exit when tries >= 2;   -- 같은 id 를 다른 호출이 막 넣었다 — 한 번 더 보면 위의 '있음' 길로 간다
    end loop;
    return jsonb_build_object('ok', false, 'err', 'not_found');
end $$;

create or replace function public.qset_delete(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); k int;
begin
    if me is null then return jsonb_build_object('ok', false, 'err', 'login'); end if;
    if public._qset_rate(me) then return jsonb_build_object('ok', false, 'err', 'rate'); end if;
    delete from public.qlive_sets where id = p_id and owner = me;
    get diagnostics k = row_count;
    return jsonb_build_object('ok', true, 'deleted', k > 0);
end $$;

-- 방을 열었다(진행 횟수·마지막 사용). 실패해도 방에는 아무 영향이 없다.
create or replace function public.qset_used(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare me uuid := auth.uid(); k int;
begin
    if me is null then return jsonb_build_object('ok', false, 'err', 'login'); end if;
    if public._qset_rate(me) then return jsonb_build_object('ok', false, 'err', 'rate'); end if;
    update public.qlive_sets set plays = plays + 1, used_at = now() where id = p_id and owner = me;
    get diagnostics k = row_count;
    if k = 0 then return jsonb_build_object('ok', false, 'err', 'not_found'); end if;
    return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- 4. 권한 — Supabase 는 public 스키마의 새 함수에 anon·authenticated 실행 권한을 기본으로 준다. 전부 걷고 다시 준다.
-- ---------------------------------------------------------------------
revoke all on function public._qset_txt(text, boolean), public._qset_norm(jsonb), public._qset_banned(),
    public._qset_rate(uuid), public.qset_list(), public.qset_get(uuid), public.qset_save(uuid, int, text, jsonb),
    public.qset_delete(uuid), public.qset_used(uuid)
    from public, anon, authenticated;
grant execute on function public.qset_list(), public.qset_get(uuid), public.qset_save(uuid, int, text, jsonb),
    public.qset_delete(uuid), public.qset_used(uuid)
    to authenticated;

-- ---------------------------------------------------------------------
-- 5. 자가 시험 — 가짜 계정 둘로 실제 흐름을 돈다. 시험 행(계정·세트·한도)은 하위 트랜잭션을 되돌려 전부 사라진다.
--    하나라도 틀리면 예외 → 파일 전체가 취소된다. 가짜 계정을 못 만드는 DB 면 계정 없이 되는 부분만 시험하고 알린다.
-- ---------------------------------------------------------------------
create or replace function pg_temp.qs_ok(p_cond boolean, p_msg text) returns int language plpgsql as $$
begin
    if p_cond is not true then raise exception 'qset 자가 시험 실패: %', p_msg; end if;
    return 1;
end $$;
create or replace function pg_temp.qs_as(p_uid uuid) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
    perform set_config('request.jwt.claims', case when p_uid is null then '' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
end $$;
create or replace function pg_temp.qs_q(p_q text, p_o text[], p_c int, p_h text default null) returns jsonb language sql as $$
    select jsonb_strip_nulls(jsonb_build_object('q', p_q, 'o', to_jsonb(p_o), 'c', p_c, 'h', p_h))
$$;

do $selftest$
declare
    n int := 0; v_full boolean := false; v_err text := '';
    ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
    s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid(); s3 uuid := gen_random_uuid();
    r jsonb; qs jsonb; big jsonb; i int; v_ban boolean := false;
begin
    begin
        -- 계정 없이
        perform pg_temp.qs_as(null);
        n := n + pg_temp.qs_ok(public.qset_list() ->> 'err' = 'login', '손님 목록 = login');
        n := n + pg_temp.qs_ok(public.qset_save(s1, 0, 't', '[]') ->> 'err' = 'login', '손님 저장 = login');
        n := n + pg_temp.qs_ok(public.qset_get(s1) ->> 'err' = 'login', '손님 읽기 = login');
        n := n + pg_temp.qs_ok(public.qset_delete(s1) ->> 'err' = 'login', '손님 삭제 = login');
        n := n + pg_temp.qs_ok(public.qset_used(s1) ->> 'err' = 'login', '손님 사용 = login');
        -- 정리 함수(계정 불필요)
        n := n + pg_temp.qs_ok(public._qset_txt(E'  a \t b\r\n\r\n\r\n c  ', true) = E'a b\n\nc', '여러 줄 정리');
        n := n + pg_temp.qs_ok(public._qset_txt(E' x\n  y​ ', false) = 'x y', '한 줄 정리');
        r := public._qset_norm(jsonb_build_array(pg_temp.qs_q('q', array['Apple', ' apple '], 0)));
        n := n + pg_temp.qs_ok(r ->> 'why' = 'dup', '대소문자만 다른 보기 = dup');
        r := public._qset_norm(jsonb_build_array(pg_temp.qs_q('q', array['ＡＢ', 'ab'], 0)));
        n := n + pg_temp.qs_ok(r ->> 'why' = 'dup', '전각만 다른 보기 = dup');

        begin
            insert into auth.users (id) values (ua), (ub);
            v_full := true;
        exception when others then
            v_err := sqlerrm;
        end;

        if v_full then
            perform pg_temp.qs_as(ua);
            qs := jsonb_build_array(
                jsonb_build_object('q', E'  우리 팀\t막내는?  ', 'o', jsonb_build_array(' 민수 ', '지영', '철수'), 'c', 1, 'h', '  '),
                jsonb_build_object('q', '사무실은 3층이다', 'o', jsonb_build_array('O', 'X'), 'c', 0, 't', 'ox', 'h', '맞아요'));
            r := public.qset_save(s1, 0, '  송년회   퀴즈 ', qs);
            n := n + pg_temp.qs_ok((r ->> 'ok')::boolean and (r ->> 'rev')::int = 1 and (r ->> 'n')::int = 2, '새 세트 저장 ' || r::text);
            r := public.qset_get(s1);
            n := n + pg_temp.qs_ok(r -> 'set' ->> 'title' = '송년회 퀴즈', '제목 정리');
            n := n + pg_temp.qs_ok(r -> 'set' -> 'questions' -> 0 = '{"q":"우리 팀 막내는?","o":["민수","지영","철수"],"c":1}'::jsonb, '문제 정리·빈 해설 키 없음 ' || (r -> 'set' -> 'questions' -> 0)::text);
            n := n + pg_temp.qs_ok(r -> 'set' -> 'questions' -> 1 = '{"q":"사무실은 3층이다","o":["O","X"],"c":0,"h":"맞아요","t":"ox"}'::jsonb, 'OX 문제 ' || (r -> 'set' -> 'questions' -> 1)::text);
            r := public.qset_save(s1, 0, '송년회 퀴즈', qs);
            n := n + pg_temp.qs_ok((r ->> 'ok')::boolean and (r ->> 'rev')::int = 1 and (r ->> 'same')::boolean, '같은 내용 다시 보내기 = ok(멱등)');
            r := public.qset_list();
            n := n + pg_temp.qs_ok(jsonb_array_length(r -> 'sets') = 1 and r -> 'sets' -> 0 ->> 'first' = '우리 팀 막내는?' and (r ->> 'max')::int = 50, '목록 1개·첫 문제');
            r := public.qset_save(s1, 1, '송년회 퀴즈 2', qs);
            n := n + pg_temp.qs_ok((r ->> 'rev')::int = 2, '고쳐 저장 rev 2');
            r := public.qset_save(s1, 1, '다른 기기', qs);
            n := n + pg_temp.qs_ok(r ->> 'err' = 'stale' and (r ->> 'rev')::int = 2, '낡은 rev = stale');
            r := public.qset_save(s2, 3, '지워진 세트', qs);
            n := n + pg_temp.qs_ok(r ->> 'err' = 'gone', '없는 세트에 base_rev>0 = gone');
            r := public.qset_used(s1);
            n := n + pg_temp.qs_ok((r ->> 'ok')::boolean and (public.qset_get(s1) -> 'set' ->> 'plays')::int = 1, '사용 기록');

            -- 남의 세트
            perform pg_temp.qs_as(ub);
            n := n + pg_temp.qs_ok(public.qset_get(s1) ->> 'err' = 'not_found', '남의 세트 읽기 = not_found');
            n := n + pg_temp.qs_ok(public.qset_save(s1, 2, '탈취', qs) ->> 'err' = 'gone', '남의 세트 저장 = 없는 세트와 같은 gone');
            n := n + pg_temp.qs_ok(public.qset_save(s1, 0, '탈취', qs) ->> 'err' = 'not_found', '남의 세트 id 로 새로 만들기 = not_found');
            n := n + pg_temp.qs_ok(not (public.qset_delete(s1) ->> 'deleted')::boolean, '남의 세트 삭제 = 0행');
            n := n + pg_temp.qs_ok(public.qset_used(s1) ->> 'err' = 'not_found', '남의 세트 사용 = not_found');
            n := n + pg_temp.qs_ok(jsonb_array_length(public.qset_list() -> 'sets') = 0, '남의 목록에 안 보인다');
            perform pg_temp.qs_as(ua);
            n := n + pg_temp.qs_ok(public.qset_get(s1) -> 'set' ->> 'title' = '송년회 퀴즈 2', '주인 세트는 그대로');

            -- 검사
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, '   ', qs) ->> 'err' = 'bad_title', '빈 제목');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, repeat('가', 61), qs) ->> 'err' = 'bad_title', '61자 제목');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', '{}'::jsonb) ->> 'err' = 'bad_count', '배열 아님');
            select jsonb_agg(pg_temp.qs_q('문제' || g, array['a', 'b'], 0)) into big from generate_series(1, 61) g;
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', big) ->> 'err' = 'bad_count', '61문제');
            r := public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q('ok', array['a', 'b'], 0), '"x"'::jsonb));
            n := n + pg_temp.qs_ok(r ->> 'why' = 'shape' and (r ->> 'i')::int = 1, '객체 아님 i=1');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q('q', array['a'], 0))) ->> 'why' = 'opts', '보기 1개');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q('q', array['a', 'b', 'c', 'd', 'e'], 0))) ->> 'why' = 'opts', '보기 5개');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q('q', array['a', '  '], 0))) ->> 'why' = 'opt', '빈 보기');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q('q', array['a', repeat('b', 81)], 0))) ->> 'why' = 'opt', '81자 보기');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q('q', array['a', 'b'], 2))) ->> 'why' = 'correct', '정답 범위 밖');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', '[{"q":"q","o":["a","b"],"c":"1"}]'::jsonb) ->> 'why' = 'correct', '정답이 글자');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', '[{"q":"q","o":["a","b"],"c":0.5}]'::jsonb) ->> 'why' = 'correct', '정답이 소수');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q(repeat('가', 241), array['a', 'b'], 0))) ->> 'why' = 'text', '241자 질문');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q(' ', array['a', 'b'], 0))) ->> 'why' = 'text', '빈 질문');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', jsonb_build_array(pg_temp.qs_q('q', array['a', 'b'], 0, repeat('h', 241)))) ->> 'why' = 'hint', '241자 해설');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', '[{"q":"q","o":["a","b"],"c":0,"t":"multi"}]'::jsonb) ->> 'why' = 'type', '모르는 종류');
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', '[{"q":"q","o":["a","b","c"],"c":0,"t":"ox"}]'::jsonb) ->> 'why' = 'opts', 'OX 는 보기 2개');
            select jsonb_agg(pg_temp.qs_q(repeat('"', 240), array[repeat('"', 80), repeat('\', 80), repeat('"', 79) || 'a', repeat('\', 79) || 'a'], 0, repeat('"', 240)))
              into big from generate_series(1, 60) g;
            n := n + pg_temp.qs_ok(public.qset_save(s3, 0, 't', big) ->> 'err' = 'too_large', '방 한도를 넘는 크기 = too_large');
            n := n + pg_temp.qs_ok(public.qset_get(s3) ->> 'err' = 'not_found', '검사에 걸린 저장은 행을 남기지 않는다');
            r := public.qset_save(s3, 0, '빈 세트', '[]');
            n := n + pg_temp.qs_ok((r ->> 'ok')::boolean and (r ->> 'n')::int = 0, '빈 세트는 저장된다');

            -- 세트 수 한도(직접 넣어 50개를 채운다 — 쓰기 한도와 따로 본다)
            insert into public.qlive_sets (id, owner, title) select gen_random_uuid(), ua, '채움' || g from generate_series(1, 48) g;
            delete from public.qlive_set_rate where owner = ua;
            n := n + pg_temp.qs_ok(public.qset_save(gen_random_uuid(), 0, '51번째', '[]') ->> 'err' = 'limit', '세트 50개 한도');
            n := n + pg_temp.qs_ok((public.qset_save(s1, 2, '고치기는 된다', qs) ->> 'ok')::boolean, '한도여도 기존 세트 고치기는 된다');

            -- 삭제
            r := public.qset_delete(s3);
            n := n + pg_temp.qs_ok((r ->> 'deleted')::boolean and public.qset_get(s3) ->> 'err' = 'not_found', '삭제');
            n := n + pg_temp.qs_ok(not (public.qset_delete(s3) ->> 'deleted')::boolean, '두 번 삭제 = 0행');

            -- 쓰기 한도(분당 40 — 한 트랜잭션 안이라 now() 가 같은 분이다)
            delete from public.qlive_set_rate where owner = ua;
            for i in 1 .. 40 loop
                r := public.qset_used(s1);
                if not (r ->> 'ok')::boolean then raise exception 'qset 자가 시험 실패: 한도 전 %번째 = %', i, r; end if;
            end loop;
            n := n + pg_temp.qs_ok(public.qset_used(s1) ->> 'err' = 'rate', '41번째 쓰기 = rate');
            n := n + pg_temp.qs_ok(public.qset_save(s1, 3, 'x', qs) ->> 'err' = 'rate', '한도는 저장에도');
            n := n + pg_temp.qs_ok((public.qset_list() ->> 'ok')::boolean, '읽기는 한도와 무관');
            delete from public.qlive_set_rate where owner = ua;

            -- 정지된 계정(칸과 함수가 있는 DB 에서만)
            if to_regprocedure('public.is_active()') is not null
               and exists (select 1 from pg_attribute where attrelid = to_regclass('public.profiles') and attname = 'banned_at' and not attisdropped) then
                begin
                    if not exists (select 1 from public.profiles where id = ua) then
                        insert into public.profiles (id, nickname) values (ua, 'Qs' || substr(md5(ua::text), 1, 10));
                    end if;
                    update public.profiles set banned_at = now() where id = ua;
                    v_ban := true;
                exception when others then
                    v_ban := false;
                end;
                if v_ban then
                    n := n + pg_temp.qs_ok(public.qset_save(s1, 3, '정지', qs) ->> 'err' = 'banned', '정지된 계정 저장 = banned');
                    n := n + pg_temp.qs_ok((public.qset_get(s1) ->> 'ok')::boolean, '정지돼도 자기 세트는 읽는다');
                end if;
            end if;
        end if;

        -- 권한
        n := n + pg_temp.qs_ok(not has_function_privilege('anon', 'public.qset_save(uuid,int,text,jsonb)', 'execute')
            and not has_function_privilege('anon', 'public.qset_list()', 'execute')
            and not has_function_privilege('authenticated', 'public._qset_norm(jsonb)', 'execute')
            and not has_function_privilege('authenticated', 'public._qset_rate(uuid)', 'execute'), '손님·내부 함수 잠김');
        n := n + pg_temp.qs_ok(has_function_privilege('authenticated', 'public.qset_save(uuid,int,text,jsonb)', 'execute')
            and has_function_privilege('authenticated', 'public.qset_get(uuid)', 'execute'), '로그인 사용자는 RPC 실행');
        n := n + pg_temp.qs_ok(not has_table_privilege('authenticated', 'public.qlive_sets', 'select')
            and not has_table_privilege('anon', 'public.qlive_sets', 'select')
            and not has_table_privilege('authenticated', 'public.qlive_set_rate', 'insert'), '표 직접 권한 없음');

        raise exception 'qset_selftest_done' using errcode = 'QS001';
    exception when sqlstate 'QS001' then
        null;
    end;
    perform set_config('qset.selftest', case when v_full then 'ok ' || n || ' checks (full)'
        else 'ok ' || n || ' checks (no fake users: ' || left(v_err, 60) || ')' end, false);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('request.jwt.claims', '', true);
end
$selftest$;

drop function if exists pg_temp.qs_ok(boolean, text);
drop function if exists pg_temp.qs_as(uuid);
drop function if exists pg_temp.qs_q(text, text[], int, text);

notify pgrst, 'reload schema';
commit;

-- 확인: 한 행. selftest 가 'ok … (full)' 이고 나머지가 전부 true 여야 한다
select current_setting('qset.selftest', true) as selftest,
       current_setting('qset.selftest', true) like 'ok % (full)' as selftest_full,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
           and proname in ('qset_list', 'qset_get', 'qset_save', 'qset_delete', 'qset_used')) = 5 as funcs_ok,
       (select bool_and(relrowsecurity) from pg_class where oid in ('public.qlive_sets'::regclass, 'public.qlive_set_rate'::regclass)) as tables_rls,
       not has_function_privilege('anon', 'public.qset_save(uuid,int,text,jsonb)', 'execute') as anon_locked,
       has_function_privilege('authenticated', 'public.qset_list()', 'execute') as auth_open;
