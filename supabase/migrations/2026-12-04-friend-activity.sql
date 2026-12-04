-- Apply after player-battle-tags and room-member-cards. Existing friendships stay intact.
begin;

-- Clients already write friendship requests, acceptances and blocks directly.
-- Validate transitions on the stored row, including requests crossed in send_friend_request().
create or replace function public.validate_friendship_transition()
returns trigger language plpgsql set search_path = '' as $$
declare
    actor uuid := auth.uid();
begin
    -- The privileged friend-request RPC performs its own transition checks.
    -- Administrative sessions and owner-run FK actions keep their existing semantics.
    if actor is null or current_user in ('postgres','supabase_admin','service_role') then return new; end if;
    if actor not in (new.user_a, new.user_b) then raise exception 'not_participant' using errcode='42501'; end if;
    if tg_op = 'UPDATE' then
        if (new.user_a,new.user_b) is distinct from (old.user_a,old.user_b) then
            raise exception 'friend_pair_immutable' using errcode='42501';
        end if;
        if old.status = 'blocked' and old.blocked_by is distinct from actor then
            raise exception 'blocked' using errcode='42501';
        end if;
        new.created_at := old.created_at;
    end if;
    if new.status = 'blocked' and new.blocked_by = actor then
        if tg_op = 'INSERT' and new.requester_id <> actor then raise exception 'invalid_requester' using errcode='42501'; end if;
        if tg_op = 'UPDATE' then new.requester_id := old.requester_id; end if;
        new.blocked_at := statement_timestamp();
        return new;
    end if;
    if tg_op = 'INSERT' and new.status = 'pending' and new.requester_id = actor
       and new.blocked_by is null then
        new.created_at := statement_timestamp(); new.accepted_at := null; new.blocked_at := null;
        return new;
    end if;
    if tg_op = 'UPDATE' and old.status = 'pending' and old.requester_id <> actor
       and new.status = 'accepted' and new.requester_id = old.requester_id and new.blocked_by is null
       and public.is_active() then
        new.accepted_at := statement_timestamp(); new.blocked_at := null;
        return new;
    end if;
    if tg_op = 'UPDATE' and old.status = 'accepted' and new.status = 'accepted'
       and new.requester_id = old.requester_id and new.blocked_by is null then return old; end if;
    raise exception 'invalid_friendship_transition' using errcode='42501';
end;
$$;
revoke all on function public.validate_friendship_transition() from public, anon, authenticated;
drop trigger if exists validate_friendship_transition on public.friendships;
create trigger validate_friendship_transition before insert or update on public.friendships
for each row execute function public.validate_friendship_transition();
revoke truncate, trigger, references on public.friendships from public, anon, authenticated;

drop policy if exists friendships_delete_own on public.friendships;
create policy friendships_delete_own on public.friendships for delete
    using (auth.uid() in (user_a,user_b) and (status <> 'blocked' or blocked_by = auth.uid()));

-- Private, short-lived session leases. There is no URL, invite token, PIN or room title here.
create table if not exists public.friend_activity_sessions (
    user_id uuid not null references public.profiles(id) on delete cascade,
    session_id uuid not null,
    revision bigint not null,
    is_online boolean not null,
    game_id text collate "C",
    room_code text collate "C",
    room_fp text collate "C",
    activity_id uuid not null,
    online_since timestamptz,
    last_online_at timestamptz,
    changed_at timestamptz not null,
    updated_at timestamptz not null,
    primary key(user_id, session_id)
);
create index if not exists friend_activity_expiry_idx on public.friend_activity_sessions(updated_at);
alter table public.friend_activity_sessions enable row level security;
revoke all on public.friend_activity_sessions from public, anon, authenticated, service_role;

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

-- Going invisible revokes existing room handles at once, including from other devices.
create or replace function public.hide_friend_activity()
returns trigger language plpgsql security definer set search_path='' as $$
begin
    update public.friend_activity_sessions set is_online=false, game_id=null, room_code=null, room_fp=null,
        activity_id=gen_random_uuid(), online_since=null, last_online_at=null, updated_at=statement_timestamp()
    where user_id=new.id;
    return new;
end;
$$;
revoke all on function public.hide_friend_activity() from public,anon,authenticated,service_role;
drop trigger if exists hide_friend_activity on public.profiles;
create trigger hide_friend_activity after update of manual_status,banned_at on public.profiles for each row
    when ((new.manual_status='offline' and old.manual_status is distinct from new.manual_status)
        or (new.banned_at is not null and old.banned_at is null))
    execute function public.hide_friend_activity();

-- Shared selection for both list and click: a recently active game outranks a
-- non-game tab; heartbeats keep a lease alive without stealing focus from newer games.
create or replace function public.current_friend_sessions(p_target uuid)
returns table(friend_id uuid,game_id text,status text,activity_id uuid,online_since timestamptz,room_code text,room_fp text)
language sql stable security definer set search_path='' as $$
    select p.id,s.game_id,coalesce(p.manual_status,'online'),s.activity_id,s.online_since,s.room_code,s.room_fp
    from public.friendships f
    join public.profiles p on p.id=case when f.user_a=auth.uid() then f.user_b else f.user_a end
    cross join lateral (
        select a.* from public.friend_activity_sessions a where a.user_id=p.id and a.is_online
           and a.updated_at > statement_timestamp()-interval '75 seconds'
        order by (a.game_id is not null) desc,a.changed_at desc,a.session_id limit 1
    ) s
    where auth.uid() in (f.user_a,f.user_b) and f.status='accepted' and public.is_active()
      and (p_target is null or p_target=p.id) and p.profile_complete and p.banned_at is null
      and coalesce(p.manual_status,'online') <> 'offline';
$$;
revoke all on function public.current_friend_sessions(uuid) from public,anon,authenticated,service_role;

create or replace function public.get_friend_activities()
returns table(friend_id uuid,game_id text,can_join boolean,activity_id uuid,status text,online_since timestamptz)
language sql stable security definer set search_path='' as $$
    select s.friend_id,s.game_id,s.room_code is not null and s.status='online',s.activity_id,s.status,s.online_since
    from public.current_friend_sessions(null) s;
$$;
revoke all on function public.get_friend_activities() from public,anon,authenticated,service_role;
grant execute on function public.get_friend_activities() to authenticated;

-- Membership and the displayed activity are checked again when the user clicks.
-- Client verifies the live host's signed public listing; the room host admits the player.
create or replace function public.get_friend_join_target(p_friend_id uuid,p_activity_id uuid)
returns table(game_id text,room_code text,room_fp text)
language sql stable security definer set search_path='' as $$
    select s.game_id,s.room_code,s.room_fp from public.current_friend_sessions(p_friend_id) s
    where s.friend_id=p_friend_id and s.activity_id=p_activity_id and s.status='online' and s.room_code is not null;
$$;
revoke all on function public.get_friend_join_target(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_friend_join_target(uuid,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
