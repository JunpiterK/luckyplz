-- Player moderation, phase 1: reports, graduated sanctions, operator queue.
-- Apply by hand in the Supabase SQL editor. Idempotent. ORDER INDEPENDENT with
-- 2026-12-05-friend-visibility.sql and 2026-12-05-unique-nicknames.sql (see the notes below);
-- it needs 2026-12-04-friend-activity.sql (friend_activity_sessions) and the admin/RBAC
-- migration (is_admin) to exist already.
--
-- What this adds
--   player_reports      one row per (reporter,target) while open. Evidence (last 20 messages
--                       of the reporter<->target DM, or of a shared group chat) is copied
--                       SERVER-SIDE in submit_player_report(); the client cannot supply it.
--                       Bodies are stripped of control characters and cut to 300 chars; an
--                       oversize array drops its oldest items instead of failing the report.
--   player_sanctions    warning | chat_mute | mp_suspend | ban | rename
--   moderation_audit    append-only log of every operator action
--   Enforcement         chat_mute  -> BEFORE INSERT triggers on direct_messages / chat_messages
--                       mp_suspend -> BEFORE INSERT trigger on game_invites; current_friend_sessions()
--                                     (drives get_friend_activities / get_friend_join_target) shows a
--                                     suspended TARGET's status only (no game, room or can_join) and a
--                                     suspended VIEWER nothing; publish_friend_activity() stores no
--                                     game or room for a suspended account
--                       ban        -> existing profiles.banned_at path (is_active())
--                       rename     -> profiles.nickname_needs_change, set and lifted through the
--                                     definer RPCs for any is_admin() caller (the nickname trigger
--                                     honours the transaction-local flag lp.mod_rename_flag).
--                                     A flag that was already set (duplicate-rename step of
--                                     unique-nicknames, or an earlier sanction) is NOT owned by the
--                                     new sanction and lifting it never clears it.
--   Privileged columns  profiles.role / banned_at / banned_by / ban_reason / nickname_needs_change /
--                       created_at are pinned for client roles (same block as
--                       2026-12-05-profile-privileged-columns.sql, which can be applied on its own first).
--
-- Order independence with friend-visibility: both files declare the SAME final bodies of
-- publish_friend_activity() and current_friend_sessions() (marked shared-block) and both call
-- public.is_mp_suspended(uuid). friend-visibility creates that helper only as a stub returning
-- false when it is missing; this file always installs the real one. No function body is patched.
--
-- NOT enforceable in the database: games are playable without login and Rooms v2 is
-- device-keyed peer-to-peer. A suspended or muted account can still open a game, create or
-- join a room as an anonymous device, and chat inside a room (room chat never touches the DB).
-- mp_suspend therefore limits account-bound multiplayer features only: invitations, following
-- friends into rooms, and seeing friends' room activity.
begin;

do $pre$
begin
    if to_regclass('public.friend_activity_sessions') is null then
        raise exception 'reports-sanctions: apply 2026-12-04-friend-activity.sql first (public.friend_activity_sessions is missing)';
    end if;
end
$pre$;

-- ---------------------------------------------------------------------
-- 0. Privileged profile columns (identical to 2026-12-05-profile-privileged-columns.sql)
-- ---------------------------------------------------------------------
-- Same definitions as 2026-04-21-admin-rbac.sql and 2026-12-05-unique-nicknames.sql, so this file
-- works on any database no matter which of those ran.
alter table public.profiles add column if not exists role text default 'user'
    check (role in ('user','admin','super_admin'));
alter table public.profiles add column if not exists banned_at timestamptz;
alter table public.profiles add column if not exists banned_by uuid references auth.users(id) on delete set null;
alter table public.profiles add column if not exists ban_reason text
    check (ban_reason is null or char_length(ban_reason) <= 500);
alter table public.profiles add column if not exists nickname_needs_change boolean not null default false;

create or replace function public.profiles_privileged_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
    if current_user not in ('authenticated', 'anon') then return new; end if;
    if tg_op = 'INSERT' then
        new.role := 'user';
        new.banned_at := null; new.banned_by := null; new.ban_reason := null;
        new.nickname_needs_change := false;
        new.created_at := now();
        return new;
    end if;
    new.role := old.role;
    new.banned_at := old.banned_at; new.banned_by := old.banned_by; new.ban_reason := old.ban_reason;
    new.nickname_needs_change := old.nickname_needs_change;
    new.created_at := old.created_at;
    if old.profile_complete and not new.profile_complete then new.profile_complete := true; end if;
    return new;
end;
$$;
revoke all on function public.profiles_privileged_guard() from public, anon, authenticated, service_role;
drop trigger if exists aa_profile_privileged_guard on public.profiles;
create trigger aa_profile_privileged_guard before insert or update on public.profiles
    for each row execute function public.profiles_privileged_guard();

-- Defence in depth: the updated row must still be the caller's own.
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update
    using (auth.uid() = id) with check (auth.uid() = id);

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists public.player_reports (
    id          bigint generated always as identity primary key,
    reporter_id uuid not null references auth.users(id) on delete cascade,
    target_id   uuid not null references auth.users(id) on delete cascade,
    reason      text not null check (reason in ('abuse','unsporting','cheating','name')),
    note        text check (note is null or char_length(note) <= 300),
    context     jsonb not null default '{}'::jsonb check (jsonb_typeof(context) = 'object' and length(context::text) <= 1000),
    evidence    jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence) = 'array' and length(evidence::text) <= 60000),
    status      text not null default 'open' check (status in ('open','actioned','dismissed')),
    handled_by  uuid references auth.users(id) on delete set null,
    handled_at  timestamptz,
    created_at  timestamptz not null default now(),
    constraint player_reports_not_self check (reporter_id <> target_id)
);
create unique index if not exists player_reports_one_open
    on public.player_reports (reporter_id, target_id) where status = 'open';
create index if not exists player_reports_status_target_idx
    on public.player_reports (status, target_id, created_at desc);
create index if not exists player_reports_reporter_time_idx
    on public.player_reports (reporter_id, created_at desc);
create index if not exists player_reports_evidence_purge_idx
    on public.player_reports (handled_at) where handled_at is not null and evidence <> '[]'::jsonb;
alter table public.player_reports enable row level security;
revoke all on public.player_reports from public, anon, authenticated, service_role;

create table if not exists public.player_sanctions (
    id              bigint generated always as identity primary key,
    target_id       uuid not null references auth.users(id) on delete cascade,
    kind            text not null check (kind in ('warning','chat_mute','mp_suspend','ban','rename')),
    reason          text not null check (char_length(reason) between 1 and 300),
    starts_at       timestamptz not null default now(),
    ends_at         timestamptz,
    issued_by       uuid references auth.users(id) on delete set null,
    report_id       bigint references public.player_reports(id) on delete set null,
    acknowledged_at timestamptz,
    lifted_at       timestamptz,
    lifted_by       uuid references auth.users(id) on delete set null,
    created_at      timestamptz not null default now(),
    constraint player_sanctions_timed check (
        (kind in ('chat_mute','mp_suspend') and ends_at is not null and ends_at > starts_at)
        or (kind not in ('chat_mute','mp_suspend') and ends_at is null))
);
-- rename sanctions: true when this sanction is the one that raised profiles.nickname_needs_change
-- (false = the flag was already set by something else, e.g. the duplicate-rename migration step).
alter table public.player_sanctions add column if not exists owns_rename_flag boolean;
create index if not exists player_sanctions_target_idx on public.player_sanctions (target_id, created_at desc);
create index if not exists player_sanctions_active_idx
    on public.player_sanctions (target_id, kind) where lifted_at is null;
alter table public.player_sanctions enable row level security;
revoke all on public.player_sanctions from public, anon, authenticated, service_role;

create table if not exists public.moderation_audit (
    id          bigint generated always as identity primary key,
    admin_id    uuid references auth.users(id) on delete set null,
    action      text not null check (char_length(action) <= 40),
    target_id   uuid references auth.users(id) on delete set null,
    sanction_id bigint,
    report_ids  bigint[] not null default '{}',
    detail      jsonb not null default '{}'::jsonb,
    created_at  timestamptz not null default now()
);
create index if not exists moderation_audit_time_idx on public.moderation_audit (created_at desc);
alter table public.moderation_audit enable row level security;
revoke all on public.moderation_audit from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Internal helpers (never granted to clients)
-- ---------------------------------------------------------------------
create or replace function public.has_active_sanction(p_user uuid, p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.player_sanctions s
        where s.target_id = p_user and s.kind = p_kind and s.lifted_at is null
          and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now()));
$$;
revoke all on function public.has_active_sanction(uuid,text) from public, anon, authenticated, service_role;

create or replace function public.is_mp_suspended(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select public.has_active_sanction(p_user, 'mp_suspend');
$$;
revoke all on function public.is_mp_suspended(uuid) from public, anon, authenticated, service_role;

-- True when either of the two accounts blocked the other. Not callable by clients:
-- it would let a user probe whether somebody blocked them.
create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select a is not null and b is not null and exists (
        select 1 from public.friendships f
        where f.user_a = least(a, b) and f.user_b = greatest(a, b) and f.status = 'blocked');
$$;
revoke all on function public.is_blocked_between(uuid,uuid) from public, anon, authenticated, service_role;

-- Sets/clears profiles.nickname_needs_change for one account. The nickname trigger only honours a
-- flag change from a non-super, non-operator session when this transaction announced it through
-- lp.mod_rename_flag (a client cannot call set_config through the API). Returns true only when the
-- stored value really changed (re-read after the update), false when nothing changed.
create or replace function public._mod_set_rename_flag(p_user uuid, p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
    cur boolean;
begin
    select p.nickname_needs_change into cur from public.profiles p where p.id = p_user for update;
    if not found or cur is not distinct from p_on then return false; end if;
    perform set_config('lp.mod_rename_flag', txid_current()::text || ':' || p_user::text, true);
    update public.profiles set nickname_needs_change = p_on where id = p_user;
    perform set_config('lp.mod_rename_flag', '', true);
    select p.nickname_needs_change into cur from public.profiles p where p.id = p_user;
    return cur is not distinct from p_on;
end;
$$;
revoke all on function public._mod_set_rename_flag(uuid,boolean) from public, anon, authenticated, service_role;

-- Strips control, bidi and zero-width characters (keeps tab and newline) and cuts to p_max chars.
create or replace function public._mod_clean_text(p text, p_max int)
returns text language sql immutable set search_path = '' as $$
    select left(regexp_replace(p, '[\u0001-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]', '', 'g'), p_max);
$$;
revoke all on function public._mod_clean_text(text,int) from public, anon, authenticated, service_role;

-- Drops the OLDEST items until the evidence array fits the column check (never fails the caller).
create or replace function public._mod_fit_evidence(p_ev jsonb, p_max int default 50000)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare ev jsonb := coalesce(p_ev, '[]'::jsonb);
begin
    if jsonb_typeof(ev) <> 'array' then return '[]'::jsonb; end if;
    while jsonb_array_length(ev) > 0 and length(ev::text) > p_max loop
        ev := ev - 0;
    end loop;
    return ev;
end;
$$;
revoke all on function public._mod_fit_evidence(jsonb,int) from public, anon, authenticated, service_role;

-- Evidence is kept 90 days after a report is handled, then blanked (the report row stays so
-- counts and the audit trail remain). Bounded batch, no pg_cron.
create or replace function public._mod_purge_evidence()
returns void language sql security definer set search_path = '' as $$
    update public.player_reports set evidence = '[]'::jsonb
    where id in (
        select r.id from public.player_reports r
        where r.handled_at is not null and r.handled_at < now() - interval '90 days'
          and r.evidence <> '[]'::jsonb
        order by r.handled_at limit 200 for update skip locked);
$$;
revoke all on function public._mod_purge_evidence() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Enforcement triggers
-- ---------------------------------------------------------------------
create or replace function public.chat_mute_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if public.has_active_sanction(new.from_id, 'chat_mute') then
        raise exception using errcode = 'P0010', message = 'chat_muted';
    end if;
    return new;
end;
$$;
revoke all on function public.chat_mute_guard() from public, anon, authenticated, service_role;
drop trigger if exists zz_chat_mute_guard on public.direct_messages;
create trigger zz_chat_mute_guard before insert on public.direct_messages
    for each row execute function public.chat_mute_guard();
drop trigger if exists zz_chat_mute_guard on public.chat_messages;
create trigger zz_chat_mute_guard before insert on public.chat_messages
    for each row execute function public.chat_mute_guard();

create or replace function public.game_invite_moderation_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if public.has_active_sanction(new.from_id, 'mp_suspend') then
        raise exception using errcode = 'P0011', message = 'mp_suspended';
    end if;
    if public.is_blocked_between(new.from_id, new.to_id) then
        raise exception using errcode = 'P0004', message = 'blocked';
    end if;
    return new;
end;
$$;
revoke all on function public.game_invite_moderation_guard() from public, anon, authenticated, service_role;
drop trigger if exists zz_game_invite_moderation_guard on public.game_invites;
create trigger zz_game_invite_moderation_guard before insert on public.game_invites
    for each row execute function public.game_invite_moderation_guard();

-- Friend activity. Identical to the same blocks in 2026-12-05-friend-visibility.sql, so the final
-- function bodies do not depend on which of the two files ran last. The helper they call,
-- public.is_mp_suspended(), is defined for real above.
-- >>> shared-block:friend-functions (identical text in 2026-12-05-friend-visibility.sql)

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

-- >>> shared-block:current-friend-sessions (identical text in 2026-12-05-friend-visibility.sql)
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

-- ---------------------------------------------------------------------
-- 4. Player-facing RPCs
-- ---------------------------------------------------------------------
create or replace function public.submit_player_report(
    p_target  uuid,
    p_reason  text,
    p_note    text  default null,
    p_context jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    note_clean text := nullif(btrim(public._mod_clean_text(p_note, 1000)), '');
    ctx jsonb := '{}'::jsonb;
    k text;
    v jsonb;
    conv uuid;
    tid uuid;
    ev jsonb := '[]'::jsonb;
    old_ev jsonb;
    merged jsonb;
    item jsonb;
    existing_id bigint;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if not public.is_active() then return jsonb_build_object('ok', false, 'error', 'blocked'); end if;
    if p_target is null or p_target = me then return jsonb_build_object('ok', false, 'error', 'self'); end if;
    if p_reason is null or p_reason not in ('abuse','unsporting','cheating','name') then
        return jsonb_build_object('ok', false, 'error', 'invalid_reason');
    end if;
    if note_clean is not null and char_length(note_clean) > 300 then
        return jsonb_build_object('ok', false, 'error', 'note_too_long');
    end if;
    -- Only accounts with a finished profile can be reported.
    if not exists (select 1 from public.profiles p where p.id = p_target and p.profile_complete) then
        return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    -- Serialize this reporter's submissions so the rolling quota cannot be raced.
    perform 1 from public.profiles where id = me for no key update;

    -- Whitelisted context keys, short id-like strings only.
    if jsonb_typeof(p_context) = 'object' then
        foreach k in array array['game','room','conversation_id','source'] loop
            v := p_context -> k;
            if v is not null and jsonb_typeof(v) = 'string'
               and (v #>> '{}') collate "C" ~ '^[A-Za-z0-9_-]{1,64}$' then
                ctx := ctx || jsonb_build_object(k, v #>> '{}');
            end if;
        end loop;
    end if;

    -- Evidence, copied here from the message tables. A name report needs no chat log.
    if p_reason <> 'name' then
        if (ctx ->> 'conversation_id') is not null and (ctx ->> 'conversation_id') collate "C"
               ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            conv := (ctx ->> 'conversation_id')::uuid;
            -- Group chat: the reporter must be a member; the target a member or a past sender.
            if exists (select 1 from public.chat_members m where m.room_id = conv and m.user_id = me)
               and (exists (select 1 from public.chat_members m where m.room_id = conv and m.user_id = p_target)
                    or exists (select 1 from public.chat_messages c where c.room_id = conv and c.from_id = p_target)) then
                select coalesce(jsonb_agg(to_jsonb(e) order by e.at, e.id), '[]'::jsonb) into ev
                from (select m.id, 'group'::text as kind, m.from_id as "from",
                             public._mod_clean_text(coalesce(m.body, ''), 300) as body, m.created_at as at,
                             (m.deleted_at is not null) as deleted, public._mod_clean_text(m.attachment_url, 300) as att
                      from public.chat_messages m where m.room_id = conv
                      order by m.created_at desc, m.id desc limit 20) e;
            end if;
        end if;
        if jsonb_array_length(ev) = 0 then
            tid := md5(least(me, p_target)::text || '_' || greatest(me, p_target)::text)::uuid;
            select coalesce(jsonb_agg(to_jsonb(e) order by e.at, e.id), '[]'::jsonb) into ev
            from (select m.id, 'dm'::text as kind, m.from_id as "from",
                         public._mod_clean_text(coalesce(m.body, ''), 300) as body, m.created_at as at,
                         (m.deleted_at is not null) as deleted, public._mod_clean_text(m.attachment_url, 300) as att
                  from public.direct_messages m where m.thread_id = tid
                  order by m.created_at desc, m.id desc limit 20) e;
        end if;
        ev := public._mod_fit_evidence(ev);
    end if;

    -- One open report per (reporter, target): a repeat refreshes it and costs no quota.
    -- The FIRST non-empty evidence snapshot is kept; later snapshots only append messages not seen yet.
    select r.id, r.evidence into existing_id, old_ev from public.player_reports r
        where r.reporter_id = me and r.target_id = p_target and r.status = 'open' for update;
    if found then
        if jsonb_array_length(old_ev) = 0 then
            merged := ev;
        else
            merged := old_ev;
            for item in select t.e from jsonb_array_elements(ev) with ordinality as t(e, i) order by t.i loop
                if jsonb_array_length(merged) < 60
                   and not exists (select 1 from jsonb_array_elements(merged) m
                                    where m ->> 'id' = item ->> 'id' and m ->> 'kind' = item ->> 'kind')
                   and length((merged || jsonb_build_array(item))::text) <= 50000 then
                    merged := merged || jsonb_build_array(item);
                end if;
            end loop;
        end if;
        update public.player_reports
           set reason = p_reason, note = note_clean, context = ctx, evidence = merged
         where id = existing_id;
        return jsonb_build_object('ok', true, 'updated', true);
    end if;

    if (select count(*) from public.player_reports r
         where r.reporter_id = me and r.created_at > now() - interval '24 hours') >= 5 then
        return jsonb_build_object('ok', false, 'error', 'rate_limited');
    end if;

    insert into public.player_reports (reporter_id, target_id, reason, note, context, evidence)
        values (me, p_target, p_reason, note_clean, ctx, ev);

    if random() < 0.02 then perform public._mod_purge_evidence(); end if;
    return jsonb_build_object('ok', true, 'updated', false);
end;
$$;
revoke all on function public.submit_player_report(uuid,text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.submit_player_report(uuid,text,text,jsonb) to authenticated;

-- Active restrictions plus warnings/rename notices not yet acknowledged.
create or replace function public.my_sanctions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    act jsonb;
    notices jsonb;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'reason', s.reason,
               'starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.created_at desc), '[]'::jsonb)
      into act
      from public.player_sanctions s
     where s.target_id = me and s.kind in ('chat_mute','mp_suspend','ban') and s.lifted_at is null
       and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now());
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'reason', s.reason,
               'created_at', s.created_at) order by s.created_at desc), '[]'::jsonb)
      into notices
      from public.player_sanctions s
     where s.target_id = me and s.kind in ('warning','rename') and s.lifted_at is null
       and s.acknowledged_at is null;
    return jsonb_build_object('ok', true, 'active', act, 'notices', notices);
end;
$$;
revoke all on function public.my_sanctions() from public, anon, authenticated, service_role;
grant execute on function public.my_sanctions() to authenticated;

create or replace function public.acknowledge_sanction(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    update public.player_sanctions set acknowledged_at = now()
     where id = p_id and target_id = me and kind in ('warning','rename') and acknowledged_at is null;
    return jsonb_build_object('ok', true, 'acknowledged', found);
end;
$$;
revoke all on function public.acknowledge_sanction(bigint) from public, anon, authenticated, service_role;
grant execute on function public.acknowledge_sanction(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Operator RPCs (is_admin() gated)
-- ---------------------------------------------------------------------
create or replace function public.ops_report_queue(p_status text default 'open', p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    st  text := coalesce(p_status, 'open');
    lim int  := greatest(1, least(coalesce(p_limit, 50), 100));
    result jsonb;
begin
    if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    if st not in ('open','actioned','dismissed') then raise exception 'bad_status' using errcode = '22023'; end if;
    perform public._mod_purge_evidence();

    with r as (
        select x.id, x.reporter_id, x.target_id, x.reason, x.note, x.context, x.evidence, x.created_at
        from public.player_reports x where x.status = st
    ),
    g as (
        select r.target_id, count(*)::int as report_count, count(distinct r.reporter_id)::int as reporters,
               max(r.created_at) as latest_at, array_agg(r.id order by r.id desc) as ids
        from r group by r.target_id
        order by count(distinct r.reporter_id) desc, max(r.created_at) desc
        limit lim
    ),
    rs as (
        select r.target_id, r.reason, count(*)::int as c
        from r join g on g.target_id = r.target_id group by r.target_id, r.reason
    ),
    rsj as (select rs.target_id, jsonb_object_agg(rs.reason, rs.c) as reasons from rs group by rs.target_id),
    ln as (
        select distinct on (r.target_id) r.target_id, r.note
        from r join g on g.target_id = r.target_id where r.note is not null
        order by r.target_id, r.created_at desc
    ),
    rk as (
        select r.id, r.reporter_id, r.target_id, r.reason, r.note, r.context, r.evidence, r.created_at,
               row_number() over (partition by r.target_id order by r.created_at desc) as rn
        from r join g on g.target_id = r.target_id
    ),
    ev as (
        select rk.target_id,
               jsonb_agg(jsonb_build_object('id', rk.id, 'at', rk.created_at, 'reason', rk.reason,
                   'note', rk.note, 'context', rk.context, 'evidence', rk.evidence,
                   'reporter', jsonb_build_object('id', rk.reporter_id, 'nickname', pr.nickname,
                                                  'battle_tag', pr.battle_tag))
                   order by rk.created_at desc) as items
        from rk left join public.profiles pr on pr.id = rk.reporter_id
        where rk.rn <= 5 group by rk.target_id
    ),
    sk0 as (
        select s.id, s.target_id, s.kind, s.reason, s.starts_at, s.ends_at, s.lifted_at, s.created_at,
               row_number() over (partition by s.target_id order by s.created_at desc) as rn
        from public.player_sanctions s join g on g.target_id = s.target_id
    ),
    sk as (
        select sk0.target_id,
               jsonb_agg(jsonb_build_object('id', sk0.id, 'kind', sk0.kind, 'reason', sk0.reason,
                   'starts_at', sk0.starts_at, 'ends_at', sk0.ends_at, 'lifted_at', sk0.lifted_at,
                   'created_at', sk0.created_at) order by sk0.created_at desc) as items
        from sk0 where sk0.rn <= 10 group by sk0.target_id
    ),
    act as (
        select s.target_id, jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'ends_at', s.ends_at)) as items
        from public.player_sanctions s join g on g.target_id = s.target_id
        where s.lifted_at is null and s.kind in ('chat_mute','mp_suspend')
          and s.starts_at <= now() and s.ends_at > now()
        group by s.target_id
    )
    select jsonb_build_object(
        'ok', true,
        'status', st,
        'counts', (select coalesce(jsonb_object_agg(c.status, c.n), '{}'::jsonb)
                   from (select x.status, count(distinct x.target_id)::int as n
                         from public.player_reports x group by x.status) c),
        'rows', coalesce((
            select jsonb_agg(jsonb_build_object(
                'target_id', g.target_id, 'nickname', p.nickname, 'battle_tag', p.battle_tag,
                'role', p.role, 'banned_at', p.banned_at,
                'report_count', g.report_count, 'reporters', g.reporters,
                'reasons', coalesce(rsj.reasons, '{}'::jsonb), 'latest_note', ln.note,
                'latest_at', g.latest_at, 'report_ids', to_jsonb(g.ids),
                'reports', coalesce(ev.items, '[]'::jsonb),
                'sanctions', coalesce(sk.items, '[]'::jsonb),
                'active', coalesce(act.items, '[]'::jsonb))
                order by g.reporters desc, g.latest_at desc)
            from g
            left join public.profiles p on p.id = g.target_id
            left join rsj on rsj.target_id = g.target_id
            left join ln  on ln.target_id  = g.target_id
            left join ev  on ev.target_id  = g.target_id
            left join sk  on sk.target_id  = g.target_id
            left join act on act.target_id = g.target_id), '[]'::jsonb),
        'audit', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', a.id, 'at', a.created_at, 'action', a.action, 'admin', pa.nickname,
                'target_id', a.target_id, 'target', pt.nickname, 'detail', a.detail,
                'report_ids', to_jsonb(a.report_ids)) order by a.created_at desc, a.id desc)
            from (select x.* from public.moderation_audit x order by x.created_at desc, x.id desc limit 20) a
            left join public.profiles pa on pa.id = a.admin_id
            left join public.profiles pt on pt.id = a.target_id), '[]'::jsonb)
    ) into result;
    return result;
end;
$$;
revoke all on function public.ops_report_queue(text,int) from public, anon, authenticated, service_role;
grant execute on function public.ops_report_queue(text,int) to authenticated;

create or replace function public.ops_apply_sanction(
    p_target     uuid,
    p_kind       text,
    p_reason     text,
    p_hours      int      default null,
    p_report_ids bigint[] default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    reason_clean text := btrim(coalesce(p_reason, ''));
    target_role text;
    hrs int;
    ends timestamptz;
    sid bigint;
    marked int := 0;
    flag boolean := null;
    first_report bigint;
begin
    if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    if p_kind is null or p_kind not in ('warning','chat_mute','mp_suspend','ban','rename') then
        return jsonb_build_object('ok', false, 'error', 'bad_kind');
    end if;
    if char_length(reason_clean) not between 1 and 300 then
        return jsonb_build_object('ok', false, 'error', 'bad_reason');
    end if;
    if p_target is null or p_target = me then return jsonb_build_object('ok', false, 'error', 'cannot_target_self'); end if;
    select role into target_role from public.profiles where id = p_target;
    if not found then return jsonb_build_object('ok', false, 'error', 'target_not_found'); end if;
    if target_role in ('admin','super_admin') and not public.is_super_admin() then
        return jsonb_build_object('ok', false, 'error', 'target_is_admin');
    end if;

    if p_kind in ('chat_mute','mp_suspend') then
        hrs := least(greatest(coalesce(p_hours, case p_kind when 'chat_mute' then 24 else 168 end), 1), 24 * 90);
        ends := now() + make_interval(hours => hrs);
    end if;

    p_report_ids := coalesce(p_report_ids, '{}');
    select min(r.id) into first_report from public.player_reports r
        where r.id = any(p_report_ids) and r.target_id = p_target;

    -- rename: flag first, so the sanction records whether it owns the flag. flag is true only when the
    -- stored value really changed; a flag that was already set belongs to someone else.
    if p_kind = 'rename' then
        flag := public._mod_set_rename_flag(p_target, true);
    end if;

    insert into public.player_sanctions (target_id, kind, reason, ends_at, issued_by, report_id, owns_rename_flag)
        values (p_target, p_kind, reason_clean, ends, me, first_report,
                case when p_kind = 'rename' then coalesce(flag, false) end) returning id into sid;

    if p_kind = 'ban' then
        update public.profiles set banned_at = now(), banned_by = me, ban_reason = left(reason_clean, 500)
         where id = p_target;
    elsif p_kind = 'mp_suspend' then
        -- Revoke the room handles friends may already hold (the read side hides them as well).
        update public.friend_activity_sessions set game_id = null, room_code = null, room_fp = null,
            activity_id = gen_random_uuid(), updated_at = statement_timestamp()
         where user_id = p_target;
    end if;

    update public.player_reports
       set status = 'actioned', handled_by = me, handled_at = now()
     where id = any(p_report_ids) and target_id = p_target and status = 'open';
    get diagnostics marked = row_count;

    insert into public.moderation_audit (admin_id, action, target_id, sanction_id, report_ids, detail)
        values (me, 'sanction_' || p_kind, p_target, sid, p_report_ids,
                jsonb_build_object('reason', reason_clean, 'hours', hrs, 'ends_at', ends,
                                   'rename_flag_set', flag, 'reports_marked', marked));
    return jsonb_build_object('ok', true, 'sanction_id', sid, 'reports_marked', marked,
                              'ends_at', ends, 'rename_flag_set', flag);
end;
$$;
revoke all on function public.ops_apply_sanction(uuid,text,text,int,bigint[]) from public, anon, authenticated, service_role;
grant execute on function public.ops_apply_sanction(uuid,text,text,int,bigint[]) to authenticated;

create or replace function public.ops_dismiss_reports(p_report_ids bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    done bigint[];
begin
    if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    with u as (
        update public.player_reports set status = 'dismissed', handled_by = me, handled_at = now()
         where id = any(coalesce(p_report_ids, '{}')) and status = 'open' returning id, target_id)
    select array_agg(id) into done from u;
    done := coalesce(done, '{}');
    if cardinality(done) > 0 then
        insert into public.moderation_audit (admin_id, action, target_id, report_ids, detail)
            select me, 'dismiss', r.target_id, array_agg(r.id), '{}'::jsonb
            from public.player_reports r where r.id = any(done) group by r.target_id;
    end if;
    return jsonb_build_object('ok', true, 'dismissed', cardinality(done));
end;
$$;
revoke all on function public.ops_dismiss_reports(bigint[]) from public, anon, authenticated, service_role;
grant execute on function public.ops_dismiss_reports(bigint[]) to authenticated;

create or replace function public.ops_lift_sanction(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    s public.player_sanctions%rowtype;
    flag boolean := null;
    heir bigint;
begin
    if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    select * into s from public.player_sanctions where id = p_id for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    if s.lifted_at is not null then return jsonb_build_object('ok', false, 'error', 'already_lifted'); end if;
    update public.player_sanctions set lifted_at = now(), lifted_by = me where id = p_id;
    if s.kind = 'ban' and not exists (select 1 from public.player_sanctions o
            where o.target_id = s.target_id and o.kind = 'ban' and o.lifted_at is null and o.id <> p_id) then
        update public.profiles set banned_at = null, banned_by = null, ban_reason = null where id = s.target_id;
    elsif s.kind = 'rename' then
        flag := false;
        if coalesce(s.owns_rename_flag, false) then
            -- Hand the flag to another still-active rename sanction instead of clearing it.
            select o.id into heir from public.player_sanctions o
             where o.target_id = s.target_id and o.kind = 'rename' and o.lifted_at is null and o.id <> p_id
             order by o.id limit 1;
            if heir is not null then
                update public.player_sanctions set owns_rename_flag = true where id = heir;
            else
                flag := public._mod_set_rename_flag(s.target_id, false);
            end if;
        end if;
    end if;
    insert into public.moderation_audit (admin_id, action, target_id, sanction_id, detail)
        values (me, 'lift_' || s.kind, s.target_id, p_id, case when s.kind = 'rename' then jsonb_build_object('rename_flag_cleared', flag, 'owned', coalesce(s.owns_rename_flag, false)) else '{}'::jsonb end);
    return jsonb_build_object('ok', true, 'rename_flag_cleared', flag);
end;
$$;
revoke all on function public.ops_lift_sanction(bigint) from public, anon, authenticated, service_role;
grant execute on function public.ops_lift_sanction(bigint) to authenticated;

-- Audit rows are written only by the admin RPCs; clients must not call the logger directly.
do $$ begin
    if to_regprocedure('public._admin_log(text,uuid,jsonb)') is not null then
        revoke execute on function public._admin_log(text,uuid,jsonb) from public, anon, authenticated;
    end if;
end $$;

notify pgrst, 'reload schema';
commit;
