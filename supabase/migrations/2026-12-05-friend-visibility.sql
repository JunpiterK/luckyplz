-- Friend visibility hardening (2026-12-05). Apply after 2026-12-04-friend-activity.sql.
-- Do-not-disturb: friends see the 'dnd' status only. No game_id, no room handle, no join target,
-- whatever an old client or a stale tab publishes. Offline ('appear offline') already hides everything.
-- A multiplayer-suspended account (2026-12-05-reports-sanctions.sql, sanction mp_suspend) is treated
-- like dnd as a follow TARGET (friends get no game/room/can_join for it), and as a VIEWER it sees no
-- friend activity at all.
--
-- ORDER INDEPENDENT with 2026-12-05-reports-sanctions.sql. Both files declare the SAME final bodies of
-- publish_friend_activity() and current_friend_sessions(); both call public.is_mp_suspended(uuid).
-- This file only creates that helper as a stub returning false when it does not exist yet, and
-- reports-sanctions replaces it with the real check. Applying this file after reports-sanctions
-- therefore keeps the real helper and the guard; nothing is patched in place.
begin;

do $pre$
begin
    if to_regclass('public.friend_activity_sessions') is null then
        raise exception 'friend-visibility: apply 2026-12-04-friend-activity.sql first (public.friend_activity_sessions is missing)';
    end if;
end
$pre$;

do $stub$
begin
    if to_regprocedure('public.is_mp_suspended(uuid)') is null then
        create function public.is_mp_suspended(p_user uuid)
        returns boolean language sql stable security definer set search_path = '' as 'select false';
    end if;
end
$stub$;
revoke all on function public.is_mp_suspended(uuid) from public, anon, authenticated, service_role;

-- >>> shared-block:friend-functions (identical text in 2026-12-05-reports-sanctions.sql)

create or replace function public.publish_friend_activity(
    p_session uuid, p_revision bigint, p_game_id text, p_room_code text, p_room_fp text,
    p_online boolean default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    stamp timestamptz;
    account_status text;
    active boolean := coalesce(p_online, p_game_id is not null);
    previous public.friend_activity_sessions%rowtype;
    episode timestamptz;
    changed boolean;
begin
    if me is null then raise exception 'not_authenticated' using errcode='42501'; end if;
    if p_session is null or p_revision is null or p_revision < 0
       or (p_game_id is not null and p_game_id collate "C" !~ '^[a-z0-9][a-z0-9-]{0,31}$')
       or (p_room_code is null) <> (p_room_fp is null)
       or (p_room_code is not null and (p_game_id is null
           or p_room_code collate "C" !~ '^[2-9A-HJKMNP-TV-Z]{6}$'
           or p_room_fp collate "C" !~ '^[A-Za-z0-9_-]{22}$'))
       or (not active and p_game_id is not null) then
        raise exception 'invalid_activity' using errcode='22023';
    end if;
    -- Serialize writes from this account's tabs, including changes to visibility.
    select coalesce(manual_status,'online') into account_status from public.profiles
       where id = me and banned_at is null and profile_complete for no key update;
    if not found then return; end if;
    stamp := clock_timestamp();
    if account_status = 'offline' then active := false; end if;
    -- Do-not-disturb or a multiplayer suspension: friends may see the status, never the game or room,
    -- even from an old client or a stale tab. Nothing is stored for such an account.
    if account_status = 'dnd' or public.is_mp_suspended(me) then
        p_game_id := null; p_room_code := null; p_room_fp := null;
    end if;
    if not active then p_game_id := null; p_room_code := null; p_room_fp := null; end if;

    select * into previous from public.friend_activity_sessions where user_id=me and session_id=p_session;
    if found and previous.revision >= p_revision then return; end if;
    if previous.user_id is null then
        -- Keep withdrawal revisions briefly so an earlier write arriving late cannot re-publish a room.
        delete from public.friend_activity_sessions s where (s.user_id,s.session_id) in
            (select old.user_id,old.session_id from public.friend_activity_sessions old
              where old.updated_at < stamp - interval '10 minutes' order by old.updated_at
              limit 128 for update skip locked);
        if (select count(*) from public.friend_activity_sessions where user_id=me) >= 64 then
            delete from public.friend_activity_sessions where user_id=me and session_id=(
                select s.session_id from public.friend_activity_sessions s where s.user_id=me
                order by s.is_online, s.updated_at, s.session_id limit 1);
        end if;
    end if;
    if active then
        -- Retain the login epoch through a short navigation gap and across multiple devices.
        select s.online_since into episode from public.friend_activity_sessions s
        where s.user_id=me and s.last_online_at > stamp - interval '75 seconds'
        order by s.last_online_at desc limit 1;
        episode := coalesce(episode,stamp);
    end if;
    changed := previous.user_id is null or previous.updated_at <= stamp - interval '75 seconds'
        or (previous.is_online,previous.game_id,previous.room_code,previous.room_fp)
            is distinct from (active,p_game_id,p_room_code,p_room_fp);
    insert into public.friend_activity_sessions(user_id,session_id,revision,is_online,game_id,room_code,room_fp,
        activity_id,online_since,last_online_at,changed_at,updated_at)
    values(me,p_session,p_revision,active,p_game_id,p_room_code,p_room_fp,
        case when changed then gen_random_uuid() else previous.activity_id end,
        case when active then episode else previous.online_since end,
        case when active then stamp else previous.last_online_at end,
        case when changed then stamp else previous.changed_at end,stamp)
    on conflict(user_id,session_id) do update set revision=excluded.revision,is_online=excluded.is_online,
        game_id=excluded.game_id,room_code=excluded.room_code,room_fp=excluded.room_fp,activity_id=excluded.activity_id,
        online_since=excluded.online_since,last_online_at=excluded.last_online_at,
        changed_at=excluded.changed_at,updated_at=excluded.updated_at;
end;
$$;
revoke all on function public.publish_friend_activity(uuid,bigint,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.publish_friend_activity(uuid,bigint,text,text,text,boolean) to authenticated;

-- <<< end shared-block (publish_friend_activity)

-- Switching to do-not-disturb revokes existing room handles on every device at once (the account stays online).
create or replace function public.mask_friend_activity_dnd()
returns trigger language plpgsql security definer set search_path='' as $$
begin
    update public.friend_activity_sessions set game_id=null, room_code=null, room_fp=null,
        activity_id=gen_random_uuid(), updated_at=statement_timestamp()
    where user_id=new.id;
    return new;
end;
$$;
revoke all on function public.mask_friend_activity_dnd() from public,anon,authenticated,service_role;
drop trigger if exists mask_friend_activity_dnd on public.profiles;
create trigger mask_friend_activity_dnd after update of manual_status on public.profiles for each row
    when (new.manual_status='dnd' and old.manual_status is distinct from new.manual_status)
    execute function public.mask_friend_activity_dnd();

-- >>> shared-block:current-friend-sessions (identical text in 2026-12-05-reports-sanctions.sql)
-- Read side: the single shared selector for the roster and for the click-time recheck.
-- A target that is offline is dropped; one that is dnd or multiplayer-suspended shows its status only.
-- A suspended VIEWER sees nothing (get_friend_activities and get_friend_join_target both read this).
create or replace function public.current_friend_sessions(p_target uuid)
returns table(friend_id uuid,game_id text,status text,activity_id uuid,online_since timestamptz,room_code text,room_fp text)
language sql stable security definer set search_path='' as $$
    select p.id,
           case when v.visible then s.game_id end,
           coalesce(p.manual_status,'online'),s.activity_id,s.online_since,
           case when v.visible then s.room_code end,
           case when v.visible then s.room_fp end
    from public.friendships f
    join public.profiles p on p.id=case when f.user_a=auth.uid() then f.user_b else f.user_a end
    cross join lateral (
        select a.* from public.friend_activity_sessions a where a.user_id=p.id and a.is_online
           and a.updated_at > statement_timestamp()-interval '75 seconds'
        order by (a.game_id is not null) desc,a.changed_at desc,a.session_id limit 1
    ) s
    cross join lateral (
        select coalesce(p.manual_status,'online')='online' and not public.is_mp_suspended(p.id) as visible
    ) v
    where auth.uid() in (f.user_a,f.user_b) and f.status='accepted' and public.is_active()
      and not public.is_mp_suspended(auth.uid())
      and (p_target is null or p_target=p.id) and p.profile_complete and p.banned_at is null
      and coalesce(p.manual_status,'online') <> 'offline';
$$;
revoke all on function public.current_friend_sessions(uuid) from public,anon,authenticated,service_role;
-- <<< end shared-block (current_friend_sessions)

-- Appearing offline must not keep refreshing last_seen_at (profiles are world-readable).
create or replace function public.presence_heartbeat()
returns void
language sql security definer
set search_path = public
as $$
    update public.profiles
       set last_seen_at = now()
     where id = auth.uid() and coalesce(manual_status,'online') <> 'offline';
$$;
grant execute on function public.presence_heartbeat() to authenticated;

notify pgrst, 'reload schema';
commit;
