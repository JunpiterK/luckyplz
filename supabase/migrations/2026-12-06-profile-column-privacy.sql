-- Profile column privacy (2026-12-06). Apply AFTER the matching client build is live (see "Order").
-- Idempotent; begin/commit; safe on the current production state (the four 2026-12-05 migrations
-- are applied) and safe to run again.
--
-- The hole (pre-existing): policy profiles_select_public is using(true) and Supabase grants
-- SELECT on every column to anon, so anybody holding the public anon key could run
--     select id, manual_status, last_seen_at from profiles
-- and see exactly who is "appearing offline" (manual_status = 'offline', last_seen_at frozen at
-- the switch). updated_at tells the same story (the trigger bumps it on every update, so it
-- freezes for a hider too). email, role and the ban columns were world-readable as well.
--
-- The fix, part 1: column-level SELECT. anon and authenticated may read ONLY the columns that are
-- public by design:
--     id, nickname, battle_tag, avatar_url, bio, profile_complete, created_at, nickname_key
-- (nickname_key is derived from the nickname; find_public_players filters on it.)
-- Everything else (email, manual_status, last_seen_at, updated_at, role, banned_at, banned_by,
-- ban_reason, nickname_needs_change, the consent timestamps and any column added later) becomes
-- unreadable to the API roles. Column grants are fail-closed: a new column stays private until it is
-- granted here on purpose.
--
-- The fix, part 2: no profiles row is written by presence any more (physical-order side channel).
--   A column lock hides VALUES, but an unordered scan (GET /rest/v1/profiles?select=id,nickname) returns
--   rows in physical heap order, and every UPDATE moves the row to a new place. presence_heartbeat()
--   rewrote every VISIBLE member's row every ~45 s and never a hider's, so active rows drifted to the end
--   of the scan while a hider's row stayed put: anon could tell a hider from an active member with no
--   private column at all. Now:
--     * presence_heartbeat() writes ONLY public.profile_presence (private: RLS on, no grants to anon,
--       authenticated, public or service_role). profiles.last_seen_at is no longer updated (the column
--       stays, frozen; nothing reads it).
--     * decision on set_manual_status: the status is moved to profile_presence as well. One rewrite per
--       switch looks harmless ("any profile edit also moves the row"), but it is correlatable: a row that
--       jumps in the scan at the same second the member leaves the realtime presence map is, with high
--       likelihood, someone who just went hidden (going dnd/online does not leave the map; closing the
--       tab does not move any row). Because the move costs nothing to observe, it is removed too:
--       profile_presence.manual_status is the source of truth, profiles.manual_status is dead (default
--       'online', never written again, never read; it carries a COMMENT saying so). Every reader moved:
--       get_my_profile, admin_list_users, current_friend_sessions, publish_friend_activity, the dnd /
--       offline triggers (now on profile_presence; the ban trigger stays on profiles) and the new read-mark
--       guards. send_game_invite and the invites policy no longer read a status at all.
--     * what still moves a profiles row is a deliberate edit (nickname, avatar, bio, setup, ban, role,
--       nickname re-pick). Those are not presence signals: visible and hidden members alike do them rarely
--       and at times they choose. Leaderboards (snake / pacman / reaction records and attempts, bingo
--       winners) are world-readable by design and inherently show play activity; that was already disclosed.
--       friend_activity_sessions, room_member_cards, moderation tables have no client grants.
--
-- Own row: get_my_profile() (SECURITY DEFINER) returns the caller's whole row as jsonb, minus
-- banned_by and ban_reason, with manual_status / last_seen_at taken from profile_presence. The client
-- uses it for sign-in (ensureProfile), the status restore in lpPresence.js and the admin / ops role gates.
-- Do not select('*') from profiles and do not read a private column by name from the client any more:
-- both fail with 42501.
--
-- Friend-facing status needs no change: get_friend_activities / current_friend_sessions already drop
-- an 'offline' friend, which is exactly what a really-offline friend looks like. Last-seen is not
-- exposed to anyone but admins (admin_list_users, definer + is_admin()).
--
-- Read marks while hidden (server side): while the caller's profile_presence.manual_status is
-- 'offline', an UPDATE that would set direct_messages.read_at (receiver) or advance
-- chat_members.last_read_at (own row) keeps the old value, silently, no error. One BEFORE UPDATE
-- trigger per table covers the direct-update policy path AND mark_group_chat_read() (a definer function
-- still sees the caller's auth.uid()). An old cached tab can therefore not leak a read receipt. The new
-- client holds its marks while hidden and writes them once the status change has committed, when the
-- guard no longer applies.
--
-- Also here:
--   * send_game_invite: an invite to a hiding friend used to raise recipient_offline, while an invite to a
--     really-offline friend whose status is 'online' succeeded, so any friend could call the RPC to tell
--     the two apart. Dropping only the error is not enough: the sender may SELECT its own game_invites rows
--     (invites_select_self), so "no row appeared" would still give the hider away. The recipient check is
--     therefore removed altogether. An invite to a hidden (or banned) friend is a normal pending row that
--     nobody answers, exactly like one to a friend who closed the tab. The new client simply does not show
--     it while its own status is hidden (and shows it, if still fresh, once the member is visible again).
--   * nickname_changes_select_admin read profiles.role as the caller -> uses is_admin() (definer).
--   * invites_insert_from_friend read profiles.manual_status as the caller. INSERT on game_invites
--     is revoked for clients (the policy has been unreachable), so it is dropped.
--   * profiles is removed from the supabase_realtime publication if somebody ever added it.
--   * find_public_players stays SECURITY INVOKER: it touches only the public columns above.
--   * Every other function that reads a private column is already SECURITY DEFINER (checked:
--     admin_list_users, current_friend_sessions, presence_heartbeat, publish_friend_activity,
--     send_game_invite, set_manual_status, is_admin, is_active, finish_player_setup, ...). RLS
--     policies and triggers that read profiles are re-checked by supabase/tests/profile-column-privacy.sql.
--
-- INHERENT LIMITS (not fixable in SQL; also in docs/OPERATOR_SQL_2026-12-05.md section 5):
--   * A hider's second tab / device keeps its entry in the realtime presence map ('lp_presence', a
--     public broadcast channel that Supabase does not let the server edit) until that tab re-reads the
--     status: up to ~45 s (one heartbeat), at once for tabs of the same browser (localStorage signal).
--     The roster, activity, invitations and read marks are server-gated immediately; only that map lags.
--   * What a hider actively DOES stays visible to the people it does it to: messages sent, a room joined,
--     a score submitted. Appearing offline hides presence, not actions.
--   * A member who edits the profile shows up as "row moved"; that tells nothing about status.
--   * Realtime presence 'leave' timing still tells an observer when somebody's last tab closed; that is
--     the same for hiders and for people who closed the tab.
--
-- Order (operator):
--   1. Deploy the client build that uses get_my_profile() (it also works BEFORE this file: it falls
--      back to the old direct select when the RPC does not exist yet, remembers that for the page
--      load, and uses the RPC when a direct select is refused with 42501).
--   2. Wait 10+ minutes so open tabs pick the new build up (every page load compares its baked
--      build stamp with /build.json and hard-reloads when stale).
--   3. Paste this file into the Supabase SQL editor.
--
-- What an OLD cached client (loaded before step 1) loses after this file, until it reloads:
--   * sign-in profile load: the old ensureProfile() selects email/role/updated_at/... by name and
--     gets 42501, so that tab thinks the profile is missing and may send the member to
--     /auth/setup/; saving /me profile edits fails too (the old upsert used RETURNING *).
--   * the old lpPresence boot cannot read the member's own status, stays 'online' and would track
--     a hider into the lp_presence realtime channel until the tab reloads (the new build treats an
--     unreadable status as hidden).
--   * the admin and ops gates show "access denied" (the role is no longer readable directly).
--   * an old tab of a hidden member still pops up an invitation toast (the new build stays silent).
--   Everything else keeps working for an old client: browsing, all games, leaderboards, friends and
--   chat lists (nickname, avatar_url, profile_complete, battle_tag are still public), public
--   profile pages (find_public_players), the invite and friend-activity RPCs, set_manual_status and
--   presence_heartbeat (same signatures).
--   The loss ends with the next navigation or reload (HTML is no-store and the build-check
--   beacon forces a reload). To undo the column lock at once, run the rollback at the bottom.
--
-- Rollback (column lock only, one statement, instant, no schema reload needed):
--     grant select on public.profiles to anon, authenticated;
--   (that re-opens the column leak; profile_presence, get_my_profile(), the read-mark guards and the
--   unconditional invite insert stay and are harmless. Do NOT point anything back at profiles.manual_status:
--   it is stale for every member who changed status after this file ran.)
begin;

-- Fail early, with a message, on a database that is missing the 2026-12-05 pieces this relies on.
do $$
begin
    if to_regclass('public.profiles') is null
       or to_regprocedure('public.send_game_invite(uuid,text,text)') is null
       or to_regprocedure('public.is_admin()') is null
       or to_regprocedure('public.is_active()') is null
       or to_regprocedure('public.profiles_privileged_guard()') is null
       or to_regprocedure('public.publish_friend_activity(uuid,bigint,text,text,text,boolean)') is null
       or to_regprocedure('public.current_friend_sessions(uuid)') is null
       or to_regclass('public.friend_activity_sessions') is null then
        raise exception 'profile-column-privacy: apply the 2026-12-05 migrations first';
    end if;
end
$$;

-- [migration-only:start]
-- Block writes to profiles (set_manual_status, heartbeats, edits) while the status moves to its new table, so a
-- change committed between the backfill and the function swap cannot be lost. Milliseconds. The revoke at the
-- end needs this lock anyway.
set local lock_timeout = '20s';
lock table public.profiles in access exclusive mode;
-- [migration-only:end]

-- ---------------------------------------------------------------------------------------------
-- 1. Private presence table: the only place presence writes. RLS on, no grants to any API role (the
--    definer functions below run as the owner), so nobody can read it, count it or time it.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.profile_presence (
    user_id      uuid primary key references public.profiles(id) on delete cascade,
    manual_status text not null default 'online' check (manual_status in ('online','dnd','offline')),
    last_seen_at timestamptz
);
alter table public.profile_presence enable row level security;
revoke all on public.profile_presence from public, anon, authenticated, service_role;

-- Backfill from the old columns; a re-run never overwrites a status that was changed since.
insert into public.profile_presence(user_id, manual_status, last_seen_at)
select p.id, coalesce(p.manual_status,'online'), p.last_seen_at from public.profiles p
on conflict (user_id) do nothing;

comment on column public.profiles.manual_status is
    'DEAD since 2026-12-06: never written, never read. Source of truth is public.profile_presence.manual_status (private).';
comment on column public.profiles.last_seen_at is
    'DEAD since 2026-12-06: no longer updated. Source of truth is public.profile_presence.last_seen_at (private).';

-- ---------------------------------------------------------------------------------------------
-- 2. Writers. Neither touches public.profiles.
-- ---------------------------------------------------------------------------------------------
-- Heartbeat: stamp last-seen, a no-op while the member appears offline.
create or replace function public.presence_heartbeat()
returns void language sql security definer set search_path = '' as $$
    insert into public.profile_presence(user_id, last_seen_at)
    select p.id, now() from public.profiles p where p.id = (select auth.uid())
    on conflict (user_id) do update set last_seen_at = now()
        where public.profile_presence.manual_status <> 'offline';
$$;
revoke all on function public.presence_heartbeat() from public, anon, authenticated, service_role;
grant execute on function public.presence_heartbeat() to authenticated;

create or replace function public.set_manual_status(p_status text)
returns text language plpgsql security definer set search_path = '' as $$
begin
    if p_status is null or p_status not in ('online','dnd','offline') then
        raise exception 'bad_status';
    end if;
    insert into public.profile_presence(user_id)
        select p.id from public.profiles p where p.id = (select auth.uid())
        on conflict (user_id) do nothing;
    update public.profile_presence
       set manual_status = p_status, last_seen_at = now()
     where user_id = (select auth.uid());
    return p_status;
end;
$$;
revoke all on function public.set_manual_status(text) from public, anon, authenticated, service_role;
grant execute on function public.set_manual_status(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Triggers that followed profiles.manual_status now follow profile_presence. The ban trigger stays on
--    profiles (banned_at only).
-- ---------------------------------------------------------------------------------------------
drop trigger if exists mask_friend_activity_dnd on public.profiles;
drop trigger if exists hide_friend_activity on public.profiles;
create trigger hide_friend_activity after update of banned_at on public.profiles for each row
    when (new.banned_at is not null and old.banned_at is null)
    execute function public.hide_friend_activity();

-- Switching to do-not-disturb revokes existing room handles on every device at once (the account stays online).
create or replace function public.mask_friend_activity_dnd_presence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    update public.friend_activity_sessions set game_id=null, room_code=null, room_fp=null,
        activity_id=gen_random_uuid(), updated_at=statement_timestamp()
    where user_id=new.user_id;
    return new;
end;
$$;
revoke all on function public.mask_friend_activity_dnd_presence() from public, anon, authenticated, service_role;
drop trigger if exists mask_friend_activity_dnd on public.profile_presence;
create trigger mask_friend_activity_dnd after update of manual_status on public.profile_presence for each row
    when (new.manual_status='dnd' and old.manual_status is distinct from new.manual_status)
    execute function public.mask_friend_activity_dnd_presence();

-- Going invisible revokes existing room handles at once, including from other devices.
create or replace function public.hide_friend_activity_presence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    update public.friend_activity_sessions set is_online=false, game_id=null, room_code=null, room_fp=null,
        activity_id=gen_random_uuid(), online_since=null, last_online_at=null, updated_at=statement_timestamp()
    where user_id=new.user_id;
    return new;
end;
$$;
revoke all on function public.hide_friend_activity_presence() from public, anon, authenticated, service_role;
drop trigger if exists hide_friend_activity on public.profile_presence;
create trigger hide_friend_activity after update of manual_status on public.profile_presence for each row
    when (new.manual_status='offline' and old.manual_status is distinct from new.manual_status)
    execute function public.hide_friend_activity_presence();

drop function if exists public.mask_friend_activity_dnd();

-- ---------------------------------------------------------------------------------------------
-- 4. Readers of the status (same bodies as before except where the status comes from).
-- ---------------------------------------------------------------------------------------------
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
    insert into public.profile_presence(user_id)
        select p.id from public.profiles p where p.id = me and p.banned_at is null and p.profile_complete
        on conflict (user_id) do nothing;
    select pp.manual_status into account_status from public.profile_presence pp
        join public.profiles p on p.id = pp.user_id
       where pp.user_id = me and p.banned_at is null and p.profile_complete for no key update of pp;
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

create or replace function public.current_friend_sessions(p_target uuid)
returns table(friend_id uuid,game_id text,status text,activity_id uuid,online_since timestamptz,room_code text,room_fp text)
language sql stable security definer set search_path='' as $$
    select p.id,
           case when v.visible then s.game_id end,
           coalesce(pp.manual_status,'online'),s.activity_id,s.online_since,
           case when v.visible then s.room_code end,
           case when v.visible then s.room_fp end
    from public.friendships f
    join public.profiles p on p.id=case when f.user_a=auth.uid() then f.user_b else f.user_a end
    left join public.profile_presence pp on pp.user_id=p.id
    cross join lateral (
        select a.* from public.friend_activity_sessions a where a.user_id=p.id and a.is_online
           and a.updated_at > statement_timestamp()-interval '75 seconds'
        order by (a.game_id is not null) desc,a.changed_at desc,a.session_id limit 1
    ) s
    cross join lateral (
        select coalesce(pp.manual_status,'online')='online' and not public.is_mp_suspended(p.id) as visible
    ) v
    where auth.uid() in (f.user_a,f.user_b) and f.status='accepted' and public.is_active()
      and not public.is_mp_suspended(auth.uid())
      and (p_target is null or p_target=p.id) and p.profile_complete and p.banned_at is null
      and coalesce(pp.manual_status,'online') <> 'offline';
$$;
revoke all on function public.current_friend_sessions(uuid) from public,anon,authenticated,service_role;

create or replace function public.admin_list_users(
    p_query text default '',
    p_limit int  default 50,
    p_offset int default 0
) returns table (
    id uuid,
    nickname text,
    email text,
    avatar_url text,
    role text,
    banned_at timestamptz,
    banned_by uuid,
    ban_reason text,
    profile_complete boolean,
    manual_status text,
    last_seen_at timestamptz,
    created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'not_admin'; end if;
    return query
        select p.id, p.nickname, p.email, p.avatar_url, p.role,
               p.banned_at, p.banned_by, p.ban_reason,
               p.profile_complete, coalesce(pp.manual_status,'online'), coalesce(pp.last_seen_at, p.last_seen_at),
               p.created_at
        from public.profiles p
        left join public.profile_presence pp on pp.user_id = p.id
        where p_query = '' or
              p.nickname ilike (p_query || '%') or
              p.email    ilike (p_query || '%')
        order by (p.banned_at is not null) desc, p.created_at desc
        limit greatest(1, least(p_limit, 200))
        offset greatest(0, p_offset);
end;
$$;
grant execute on function public.admin_list_users(text, int, int) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Server-side read-mark guard: while the caller appears offline, a read receipt cannot be written.
-- ---------------------------------------------------------------------------------------------
create or replace function public.hidden_read_marks_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
begin
    if me is null then return new; end if;
    if tg_table_name = 'direct_messages' then
        if me is distinct from old.to_id then return new; end if;
        if new.read_at is not distinct from old.read_at then return new; end if;
    elsif tg_table_name = 'chat_members' then
        if me is distinct from old.user_id then return new; end if;
        if new.last_read_at is not distinct from old.last_read_at or new.last_read_at <= old.last_read_at then return new; end if;
    else
        return new;
    end if;
    if exists (select 1 from public.profile_presence pp where pp.user_id = me and pp.manual_status = 'offline') then
        -- Skip the row entirely: no error for the caller, and no new row version either
        -- (a rewritten row would move in the table and tell the other side someone just read it).
        return null;
    end if;
    return new;
end;
$$;
revoke all on function public.hidden_read_marks_guard() from public, anon, authenticated, service_role;
drop trigger if exists zz_hidden_read_marks on public.direct_messages;
create trigger zz_hidden_read_marks before update of read_at on public.direct_messages for each row
    when (new.read_at is distinct from old.read_at)
    execute function public.hidden_read_marks_guard();
drop trigger if exists zz_hidden_read_marks on public.chat_members;
create trigger zz_hidden_read_marks before update of last_read_at on public.chat_members for each row
    when (new.last_read_at is distinct from old.last_read_at)
    execute function public.hidden_read_marks_guard();

-- ---------------------------------------------------------------------------------------------
-- 6. Own-row reader. to_jsonb(p) carries whatever columns exist (consent timestamps are not in
--    schema.sql on every database), so this never breaks on drift. Not for other users, ever.
--    manual_status / last_seen_at come from profile_presence (the profiles columns are dead).
-- ---------------------------------------------------------------------------------------------
create or replace function public.get_my_profile()
returns jsonb language sql stable security definer set search_path = '' as $$
    select (to_jsonb(p) - 'banned_by' - 'ban_reason')
           || jsonb_build_object('manual_status', coalesce(pp.manual_status, 'online'),
                                 'last_seen_at', coalesce(pp.last_seen_at, p.last_seen_at))
      from public.profiles p
      left join public.profile_presence pp on pp.user_id = p.id
     where p.id = (select auth.uid())
$$;
revoke all on function public.get_my_profile() from public, anon, authenticated, service_role;
grant execute on function public.get_my_profile() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. Policies that read a private column as the caller
-- ---------------------------------------------------------------------------------------------
drop policy if exists "nickname_changes_select_admin" on public.nickname_changes;
create policy "nickname_changes_select_admin" on public.nickname_changes for select
    using (public.is_admin());

drop policy if exists "invites_insert_from_friend" on public.game_invites;

-- ---------------------------------------------------------------------------------------------
-- 8. Invitations: no recipient-status check any more (see the header). Same body as the live
--    function otherwise.
-- ---------------------------------------------------------------------------------------------
create or replace function public.send_game_invite(p_to_id uuid, p_game_type text, p_game_url text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    destination text;
    pathname text;
    new_id uuid;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if me = p_to_id then raise exception 'self_invite'; end if;
    if not public.is_active() then raise exception 'blocked'; end if;
    if p_game_url is null or char_length(p_game_url) not between 1 and 300
       or p_game_url ~ '[[:space:][:cntrl:]]' or strpos(p_game_url, chr(92)) > 0
       or p_game_type is null or p_game_type collate "C" !~ '^[a-z0-9][a-z0-9-]{0,29}$' then
        raise exception 'invalid_game_url';
    end if;
    destination := regexp_replace(p_game_url, '^https://(www[.])?luckyplz[.]com/', '/');
    pathname := split_part(split_part(destination, '?', 1), '#', 1);
    if not (pathname collate "C" ~ '^/r/[2-9A-HJKMNP-TV-Z]{6}/?$'
        or (p_game_type = 'lobby' and pathname = '/lobby/')
        or pathname = '/games/' || p_game_type || '/') then
        raise exception 'invalid_game_url';
    end if;
    -- The friendship row also serializes concurrent sends from the same pair.
    perform 1 from public.friendships f where f.user_a = least(me,p_to_id)
        and f.user_b = greatest(me,p_to_id) and f.status = 'accepted' for update;
    if not found then raise exception 'not_friends'; end if;
    update public.game_invites set status='cancelled', responded_at=now()
        where from_id = me and to_id = p_to_id and status='pending';
    insert into public.game_invites(from_id,to_id,game_type,game_url)
        values(me,p_to_id,p_game_type,destination) returning id into new_id;
    return new_id;
end;
$$;
revoke all on function public.send_game_invite(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.send_game_invite(uuid,text,text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. Realtime must never stream profile rows (it would bypass nothing today; keep it that way).
-- ---------------------------------------------------------------------------------------------
do $$
begin
    if exists (select 1 from pg_publication_tables
                where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles') then
        alter publication supabase_realtime drop table public.profiles;
    end if;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 10. The lock. Revoking the table-level privilege also drops every column grant of that kind, so a
--    re-run starts from a clean slate. service_role (bypassrls) and the table owner are untouched, so
--    every SECURITY DEFINER function keeps full access.
--    INSERT / UPDATE grants are deliberately left alone: the guard trigger and the own-row policies
--    already pin what a client may write, and older clients keep saving.
-- ---------------------------------------------------------------------------------------------
revoke select on public.profiles from public, anon, authenticated;
grant select (id, nickname, battle_tag, avatar_url, bio, profile_complete, created_at, nickname_key)
    on public.profiles to anon, authenticated;

notify pgrst, 'reload schema';
commit;
