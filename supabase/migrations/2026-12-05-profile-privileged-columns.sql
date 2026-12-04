-- Profile privileged columns (2026-12-05). Apply this one FIRST: it closes a hole on its own.
-- Idempotent; begin/commit; safe on a live database.
--
-- The hole (pre-existing): policy profiles_update_own had no WITH CHECK and no column
-- restriction, so any signed-in user could run
--     update profiles set banned_at = null where id = auth.uid();      -- lift their own ban
--     update profiles set role = 'super_admin' where id = auth.uid();  -- promote themselves
-- and the same through an upsert (profiles_insert_own also lets a brand-new row carry role).
--
-- The fix: a BEFORE INSERT/UPDATE trigger that, for the API client roles only
-- (current_user = 'authenticated' or 'anon'), pins the privileged columns:
--     role, banned_at, banned_by, ban_reason, nickname_needs_change, created_at
-- and refuses profile_complete true -> false. Writes are not rejected, the privileged value is
-- silently kept, so older clients that send whole rows keep working.
-- SECURITY DEFINER functions run as their owner (postgres), so every admin / setup RPC
-- (admin_ban_user, admin_unban_user, admin_set_role, finish_player_setup, set_manual_status,
-- presence_heartbeat, ops_apply_sanction, ...) and the SQL editor / service role are unaffected.
-- The trigger function is deliberately SECURITY INVOKER: current_user must be the caller.
--
-- Trigger name starts with "aa_" so it fires BEFORE bind_profile_nickname, which then still
-- clears nickname_needs_change when the player picks a new name.
begin;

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

-- Audit rows are written only by the admin RPCs; clients must not call the logger directly.
do $$ begin
    if to_regprocedure('public._admin_log(text,uuid,jsonb)') is not null then
        revoke execute on function public._admin_log(text,uuid,jsonb) from public, anon, authenticated;
    end if;
end $$;

notify pgrst, 'reload schema';
commit;
