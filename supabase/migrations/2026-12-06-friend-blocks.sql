-- =====================================================================
-- Migration: 친구 차단과 차단 해제 (서버가 약속을 지키게 한다)
-- Date:      2026-12-06
-- Apply:     어느 때든 — 2026-12-06-security-hardening.sql 앞이든 뒤든 상관없다(이 파일은 그 파일이 만드는
--            정책·트리거·함수를 다시 정의하지 않는다). 멱등 — 다시 돌려도 안전.
--
-- 약속
--   * 차단하면 서로의 친구 목록·대화 목록에서 사라지고, 서로 친구 요청·게임 초대·DM 을 보낼 수 없다.
--     (같이 들어 있는 그룹 채팅은 그대로다 — 그룹의 멤버십은 건드리지 않는다.)
--   * 차단당한 쪽은 알림도, 표시도 받지 않는다. 차단 행은 차단한 사람에게만 보인다(RLS). 차단당한 쪽의 요청·DM 은
--     "친구가 아님/찾을 수 없음" 과 같은 실패로 끝난다.
--   * 차단 해제 = 행 삭제. 관계는 없음으로 돌아간다(자동 친구 복구 없음). 해제는 차단한 사람만 할 수 있다.
--
-- 이미 서버가 막고 있던 것(검증만 했다): DM(dm_require_friendship + direct_messages_insert_if_friends 는 'accepted' 만
--   통과), 게임 초대(send_game_invite 는 'accepted' 필요), 친구 활동·따라가기(current_friend_sessions 는 'accepted'),
--   그룹 초대(create_group_chat · invite_to_group_chat 은 'accepted'), 차단당한 쪽의 행 UPDATE/DELETE(트리거·정책).
-- 이 파일이 새로 고치는 것
--   1) friendships SELECT 정책 — 차단당한 쪽도 행(= 'blocked-by-them')을 읽을 수 있어 차단 사실이 보였다.
--   2) send_friend_request — 차단된 상대에게 'blocked' 를 돌려줘 차단 사실을 알렸다. 이제 차단당한 쪽에는 'not_found'.
--   3) dm_inbox — 차단 관계의 대화가 받은편지함·안 읽은 수에 남았다.
--   4) 차단 직후 보류 중인 게임 초대를 취소하는 트리거(어느 경로로 차단해도 동작).
--   5) block_user / unblock_user / list_my_blocks RPC — 클라이언트가 테이블 직접 쓰기에 기대지 않게.
-- 클라이언트 호환: RPC 가 없으면(PGRST202 / 42883) 기존 upsert·delete 경로로 동작한다.
-- 남는 한계: 차단당한 쪽이 friendships 에 직접 INSERT 하면 기본키 충돌(23505)로 "행이 있다"는 것까지는 추정할 수 있다.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. 차단 행은 차단한 사람에게만 보인다
-- ---------------------------------------------------------------------
drop policy if exists "friendships_select_own" on public.friendships;
create policy "friendships_select_own"
    on public.friendships for select
    using (auth.uid() in (user_a, user_b) and (status <> 'blocked' or blocked_by = auth.uid()));

-- ---------------------------------------------------------------------
-- 2. send_friend_request — 차단 사실을 알리지 않는다
--    (본문은 2026-12-04-player-battle-tags.sql 과 같고 'blocked' 분기만 다르다)
--    차단한 본인에게는 'blocked'(이미 아는 사실, 기존 문구 "추가할 수 없는 상대예요" 가 그대로 나간다).
--    차단당한 쪽에는 'not_found' — 어느 클라이언트에서도 "찾을 수 없음" 한 줄뿐이다.
-- ---------------------------------------------------------------------
create or replace function public.send_friend_request(target_nickname text)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_id uuid;
    matches uuid[];
    a uuid; b uuid;
    existing record;
begin
    if me is null then
        return jsonb_build_object('ok', false, 'error', 'not_authenticated');
    end if;
    if not public.is_active() then
        return jsonb_build_object('ok', false, 'error', 'blocked');
    end if;
    matches := array(select p.id from public.find_public_players(target_nickname) p);
    if cardinality(matches) > 1 then
        return jsonb_build_object('ok', false, 'error', 'ambiguous');
    end if;
    target_id := matches[1];
    if target_id is null then
        return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    if target_id = me then
        return jsonb_build_object('ok', false, 'error', 'cannot_friend_self');
    end if;
    if me < target_id then a := me; b := target_id;
    else a := target_id; b := me;
    end if;
    -- Concurrent requests for the same pair share the existing friendship.
    loop
        insert into public.friendships (user_a, user_b, requester_id, status)
            values (a, b, me, 'pending') on conflict (user_a, user_b) do nothing;
        if found then return jsonb_build_object('ok', true, 'status', 'pending'); end if;
        select * into existing from public.friendships where user_a = a and user_b = b for update;
        exit when found;
    end loop;
    if existing.status = 'accepted' then
        return jsonb_build_object('ok', false, 'error', 'already_friends');
    elsif existing.status = 'blocked' then
        if existing.blocked_by is not distinct from me then
            return jsonb_build_object('ok', false, 'error', 'blocked');
        end if;
        return jsonb_build_object('ok', false, 'error', 'not_found');
    elsif existing.requester_id = me then
        return jsonb_build_object('ok', false, 'error', 'already_requested');
    end if;
    update public.friendships set status = 'accepted', accepted_at = now()
        where user_a = a and user_b = b;
    return jsonb_build_object('ok', true, 'auto_accepted', true);
end;
$$;
revoke all on function public.send_friend_request(text) from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. dm_inbox — 차단 관계(어느 쪽이 차단했든)의 대화는 목록과 안 읽은 수에서 뺀다
--    (본문은 schema.sql 의 dm_inbox 와 같고 마지막 where 한 줄만 더했다)
-- ---------------------------------------------------------------------
create or replace function public.dm_inbox()
returns table (
    thread_id       uuid,
    friend_id       uuid,
    friend_nickname text,
    friend_avatar   text,
    friend_authed   boolean,
    last_body       text,
    last_created_at timestamptz,
    last_from_me    boolean,
    unread_count    bigint
) language sql security definer
set search_path = public
as $$
    with me as (select auth.uid() as uid),
    latest as (
        select distinct on (thread_id)
            thread_id,
            case when from_id = (select uid from me) then to_id else from_id end as friend_id,
            body, created_at,
            from_id = (select uid from me) as last_from_me
        from public.direct_messages
        where deleted_at is null
          and (from_id = (select uid from me) or to_id = (select uid from me))
        order by thread_id, created_at desc
    ),
    unread as (
        select thread_id, count(*) as c
        from public.direct_messages
        where to_id = (select uid from me) and read_at is null and deleted_at is null
        group by thread_id
    )
    select l.thread_id,
           l.friend_id,
           p.nickname       as friend_nickname,
           p.avatar_url     as friend_avatar,
           p.profile_complete as friend_authed,
           l.body           as last_body,
           l.created_at     as last_created_at,
           l.last_from_me,
           coalesce(u.c, 0) as unread_count
    from latest l
    join public.profiles p on p.id = l.friend_id
    left join unread u on u.thread_id = l.thread_id
    where not exists (
        select 1 from public.friendships f
        where f.user_a = least(l.friend_id, (select uid from me))
          and f.user_b = greatest(l.friend_id, (select uid from me))
          and f.status = 'blocked')
    order by l.created_at desc;
$$;
grant execute on function public.dm_inbox() to authenticated;

-- ---------------------------------------------------------------------
-- 4. 차단 순간 보류 중인 게임 초대를 취소한다(RPC 든 클라이언트의 직접 upsert 든 같은 효과)
-- ---------------------------------------------------------------------
create or replace function public.friendship_block_effects()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    update public.game_invites
       set status = 'cancelled', responded_at = now()
     where status = 'pending'
       and ((from_id = new.user_a and to_id = new.user_b) or (from_id = new.user_b and to_id = new.user_a));
    return null;
end;
$$;
revoke all on function public.friendship_block_effects() from public, anon, authenticated, service_role;
drop trigger if exists zz_friendship_block_effects on public.friendships;
create trigger zz_friendship_block_effects after insert or update of status on public.friendships
    for each row when (new.status = 'blocked') execute function public.friendship_block_effects();

-- ---------------------------------------------------------------------
-- 5. RPC — 차단 · 차단 해제 · 내가 차단한 사람
-- ---------------------------------------------------------------------
-- 이미 상대가 나를 차단해 둔 쌍이면 그 행을 건드리지 않는다(한 쌍에 행이 하나뿐이다). 결과는 같은 ok:true 다 —
-- 차단당한 쪽이 응답으로 차단 사실을 알아내지 못하게.
create or replace function public.block_user(p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    a uuid; b uuid;
    ex public.friendships%rowtype;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if p_target is null or p_target = me then return jsonb_build_object('ok', false, 'error', 'self'); end if;
    if not exists (select 1 from public.profiles p where p.id = p_target) then
        return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    a := least(me, p_target); b := greatest(me, p_target);
    if (select count(*) from public.friendships f where f.blocked_by = me and f.status = 'blocked') >= 200 then
        return jsonb_build_object('ok', false, 'error', 'too_many');
    end if;
    loop
        select * into ex from public.friendships where user_a = a and user_b = b for update;
        if found then
            if ex.status <> 'blocked' then
                update public.friendships set status = 'blocked', blocked_by = me, blocked_at = now()
                    where user_a = a and user_b = b;
            end if;
            return jsonb_build_object('ok', true);
        end if;
        insert into public.friendships (user_a, user_b, requester_id, status, blocked_by, blocked_at)
            values (a, b, me, 'blocked', me, now()) on conflict (user_a, user_b) do nothing;
        if found then return jsonb_build_object('ok', true); end if;
    end loop;
end;
$$;
revoke all on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

-- 해제는 차단한 사람만. 해당 행이 없거나 내가 건 차단이 아니면 아무 일도 없고 removed=false 다.
create or replace function public.unblock_user(p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    gone int;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if p_target is null or p_target = me then return jsonb_build_object('ok', false, 'error', 'self'); end if;
    delete from public.friendships
     where user_a = least(me, p_target) and user_b = greatest(me, p_target)
       and status = 'blocked' and blocked_by = me;
    get diagnostics gone = row_count;
    return jsonb_build_object('ok', true, 'removed', gone > 0);
end;
$$;
revoke all on function public.unblock_user(uuid) from public, anon;
grant execute on function public.unblock_user(uuid) to authenticated;

-- 공개 열(id, nickname, battle_tag, avatar_url)만 돌려준다.
create or replace function public.list_my_blocks()
returns table (user_id uuid, nickname text, battle_tag text, avatar_url text, blocked_at timestamptz)
language sql stable security definer set search_path = '' as $$
    select p.id, p.nickname, p.battle_tag, p.avatar_url, f.blocked_at
    from public.friendships f
    join public.profiles p on p.id = case when f.user_a = auth.uid() then f.user_b else f.user_a end
    where auth.uid() in (f.user_a, f.user_b) and f.status = 'blocked' and f.blocked_by = auth.uid()
    order by f.blocked_at desc nulls last, p.id
    limit 500;
$$;
revoke all on function public.list_my_blocks() from public, anon;
grant execute on function public.list_my_blocks() to authenticated;

-- ---------------------------------------------------------------------
-- 6. 자체 점검
-- ---------------------------------------------------------------------
do $$
begin
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'friendships'
                      and policyname = 'friendships_select_own' and qual like '%blocked_by%') then
        raise exception 'friend-blocks aborted: friendships select policy not in place';
    end if;
    if to_regprocedure('public.block_user(uuid)') is null or to_regprocedure('public.unblock_user(uuid)') is null
       or to_regprocedure('public.list_my_blocks()') is null then
        raise exception 'friend-blocks aborted: rpc missing';
    end if;
end $$;

notify pgrst, 'reload schema';
commit;
