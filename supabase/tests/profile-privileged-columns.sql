-- Run with psql -v ON_ERROR_STOP=1 against a disposable Supabase-like database that has the baseline
-- schema and 2026-12-05-profile-privileged-columns.sql (or 2026-12-05-reports-sanctions.sql, which contains it).
-- Proves: a normal user cannot unban or promote themselves (UPDATE, upsert, or INSERT), cannot flip
-- profile_complete back, but still edits nickname/bio/avatar; every existing definer RPC that writes the
-- privileged columns keeps working. Rolled back at the end.
begin;
select gen_random_uuid() as u, gen_random_uuid() as adm, gen_random_uuid() as tgt,
       gen_random_uuid() as nu, gen_random_uuid() as fresh \gset
insert into auth.users(id) values (:'u'), (:'adm'), (:'tgt'), (:'nu'), (:'fresh');
insert into public.profiles(id, nickname, profile_complete) values
    (:'u', 'PrivUser', true), (:'adm', 'PrivAdmin', true), (:'tgt', 'PrivTarget', true);
update public.profiles set role = 'super_admin' where id = :'adm';
update public.profiles set banned_at = now() - interval '1 hour', banned_by = :'adm', ban_reason = 'earlier ban'
 where id = :'u';

create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', message; end if; end; $$;

-- ---- a normal (banned) user tries to free and promote themselves ------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'u', true);
update public.profiles set banned_at = null, banned_by = null, ban_reason = null where id = :'u';
update public.profiles set role = 'super_admin' where id = :'u';
update public.profiles set nickname_needs_change = true, created_at = '2000-01-01' where id = :'u';
update public.profiles set profile_complete = false where id = :'u';
insert into public.profiles(id, nickname, role, banned_at, profile_complete) values (:'u', 'PrivUser', 'super_admin', null, true)
    on conflict (id) do update set role = 'super_admin', banned_at = null, ban_reason = null;
reset role;
select pg_temp.expect(banned_at is not null and ban_reason = 'earlier ban' and banned_by = :'adm',
    'user cannot lift their own ban (update or upsert)') from public.profiles where id = :'u';
select pg_temp.expect(role = 'user', 'user cannot promote themselves (update or upsert)') from public.profiles where id = :'u';
select pg_temp.expect(not nickname_needs_change and created_at > now() - interval '1 day', 'flag and created_at are pinned')
    from public.profiles where id = :'u';
select pg_temp.expect(profile_complete, 'profile_complete cannot go true -> false') from public.profiles where id = :'u';

-- ---- normal edits still work ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'u', true);
update public.profiles set bio = 'hello', avatar_url = 'https://lh3.googleusercontent.com/a.png', nickname = 'PrivRenamed' where id = :'u';
reset role;
select pg_temp.expect(bio = 'hello' and avatar_url = 'https://lh3.googleusercontent.com/a.png' and nickname = 'PrivRenamed',
    'nickname, bio and avatar remain editable') from public.profiles where id = :'u';

-- ---- a brand-new row cannot be born privileged ---------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'nu', true);
insert into public.profiles(id, nickname, role, banned_by, nickname_needs_change) values (:'nu', 'PrivNew', 'super_admin', :'adm', true);
reset role;
select pg_temp.expect(role = 'user' and banned_at is null and banned_by is null and not nickname_needs_change,
    'insert cannot set privileged columns') from public.profiles where id = :'nu';

-- ---- cannot touch someone else's row (policy) -------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'u', true);
update public.profiles set bio = 'hijacked' where id = :'tgt';
reset role;
select pg_temp.expect(coalesce(bio, '') <> 'hijacked', 'cannot edit another profile') from public.profiles where id = :'tgt';

-- ---- existing definer RPCs keep working (current_user is the owner inside them) -----------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm', true);
select pg_temp.expect((public.admin_ban_user(:'tgt', 'rpc ban')->>'ok')::boolean, 'admin_ban_user runs');
reset role;
select pg_temp.expect(banned_at is not null and banned_by = :'adm' and ban_reason = 'rpc ban', 'ban columns written by the RPC')
    from public.profiles where id = :'tgt';
set local role authenticated;
select pg_temp.expect((public.admin_unban_user(:'tgt')->>'ok')::boolean, 'admin_unban_user runs');
select pg_temp.expect((public.admin_set_role(:'tgt', 'admin')->>'ok')::boolean, 'admin_set_role runs');
reset role;
select pg_temp.expect(banned_at is null and ban_reason is null and role = 'admin', 'unban and role change took effect')
    from public.profiles where id = :'tgt';
set local role authenticated;
select pg_temp.expect((public.admin_unban_user(:'u')->>'ok')::boolean, 'an admin can unban the earlier user');
reset role;
select pg_temp.expect(banned_at is null, 'and the column really cleared') from public.profiles where id = :'u';

set local role authenticated;
select set_config('request.jwt.claim.sub', :'fresh', true);
select pg_temp.expect((public.finish_player_setup('PrivFresh', null, null, null, null)->>'profile_complete')::boolean,
    'finish_player_setup still completes a profile');
select pg_temp.expect(public.set_manual_status('dnd') = 'dnd', 'set_manual_status runs');
reset role;
update public.profile_presence set last_seen_at = now() - interval '1 day' where user_id = :'fresh';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'fresh', true);
select public.presence_heartbeat();
reset role;
select pg_temp.expect(manual_status = 'dnd' and last_seen_at > now() - interval '1 minute', 'presence writes still work')
    from public.profile_presence where user_id = :'fresh';

-- ---- the policy now has a WITH CHECK, and the trigger is the invoker-side kind ---------------------------
select pg_temp.expect((select with_check is not null from pg_policies where tablename = 'profiles' and policyname = 'profiles_update_own'),
    'profiles_update_own has a WITH CHECK');
select pg_temp.expect(not (select prosecdef from pg_proc where proname = 'profiles_privileged_guard'),
    'guard trigger function is SECURITY INVOKER (current_user must be the caller)');
select 'profile-privileged-columns tests passed' as result;
rollback;
