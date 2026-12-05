-- Run with psql -v ON_ERROR_STOP=1 on a disposable local Supabase database
-- after 2026-12-06-friend-blocks.sql (security-hardening may be applied before or after). Rolls back.
begin;
select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as c from (select 1) x \gset
insert into auth.users(id) values (:'a'), (:'b'), (:'c');
insert into public.profiles(id, nickname, profile_complete) values
  (:'a', 'FbAlice', true), (:'b', 'FbBobby', true), (:'c', 'FbCarol', true);
select least(:'a'::uuid, :'b'::uuid) as ua, greatest(:'a'::uuid, :'b'::uuid) as ub \gset
insert into public.friendships(user_a, user_b, requester_id, status, accepted_at) values (:'ua', :'ub', :'a', 'accepted', now());

create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'ASSERT: %', message; end if; end; $$;
-- P0004 (assert_failure) is not caught by "when others", so it is listed explicitly.
create function pg_temp.try(q text) returns text language plpgsql as $$
declare r text;
begin execute q into r; return 'OK:' || coalesce(r, 'null');
exception when others or assert_failure then return 'ERR ' || sqlstate || ' ' || sqlerrm; end $$;
grant execute on function pg_temp.try(text) to public;

-- a DM and a pending game invite exist before the block
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect(pg_temp.try(format($q$insert into public.direct_messages(from_id,to_id,body) values (%L,%L,'hello') returning id::text$q$, :'a', :'b')) like 'OK:%', 'friends can DM before the block');
select pg_temp.expect(count(*) = 1, 'blocked-to-be sees the conversation in dm_inbox') from public.dm_inbox();
select set_config('request.jwt.claim.sub', :'b', true);
select pg_temp.expect(count(*) = 1 and bool_and(unread_count = 1), 'recipient has one unread message') from public.dm_inbox();
select pg_temp.try(format($q$select public.send_game_invite(%L,'dice','/games/dice/')::text$q$, :'a')) as invite_before \gset
select pg_temp.expect(:'invite_before' like 'OK:%', 'friends can invite before the block: ' || :'invite_before');
reset role;
select pg_temp.expect(count(*) = 1, 'invite is pending') from public.game_invites where status = 'pending';

-- ------------------------------------------------------------------ A blocks B through the RPC
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect(public.block_user(:'b')->>'ok' = 'true', 'block_user ok');
select pg_temp.expect(public.block_user(:'b')->>'ok' = 'true', 'block_user twice is fine');
select pg_temp.expect(public.block_user(:'a')->>'error' = 'self', 'cannot block yourself');
select pg_temp.expect(public.block_user(gen_random_uuid())->>'error' = 'not_found', 'unknown target refused');
select pg_temp.expect((select count(*) from public.friendships where status = 'blocked' and blocked_by = :'a') = 1, 'blocker sees the block row');
select pg_temp.expect((select count(*) from public.list_my_blocks()) = 1
    and (select user_id from public.list_my_blocks()) = :'b'
    and (select nickname from public.list_my_blocks()) = 'FbBobby', 'list_my_blocks returns the person I blocked');
select pg_temp.expect(count(*) = 0, 'blocker: conversation is gone from dm_inbox') from public.dm_inbox();
select pg_temp.expect(count(*) = 0, 'blocker: nobody online to follow') from public.get_friend_activities();
select pg_temp.expect(public.send_friend_request('FbBobby')->>'ok' = 'false', 'blocker cannot re-request while blocked');
select pg_temp.expect(public.send_friend_request('FbBobby')->>'error' = 'blocked', 'blocker is told it is blocked (their own block)');
select pg_temp.expect(pg_temp.try(format($q$insert into public.direct_messages(from_id,to_id,body) values (%L,%L,'x') returning id::text$q$, :'a', :'b')) like 'ERR%', 'blocker cannot DM the blocked person');
select pg_temp.expect(pg_temp.try(format($q$select public.send_game_invite(%L,'dice','/games/dice/')::text$q$, :'b')) like 'ERR%', 'blocker cannot invite the blocked person');
select pg_temp.expect(public.create_group_chat('g', array[:'b'::uuid])->>'error' = 'not_friends', 'blocker cannot pull the blocked person into a new group');

-- ------------------------------------------------------------------ what B sees and can do
select set_config('request.jwt.claim.sub', :'b', true);
select pg_temp.expect((select count(*) from public.friendships) = 0, 'blocked side cannot read the block row');
select pg_temp.expect((select count(*) from public.list_my_blocks()) = 0, 'blocked side has nothing in list_my_blocks');
select pg_temp.expect(count(*) = 0, 'blocked side: conversation is gone from dm_inbox') from public.dm_inbox();
select pg_temp.expect(count(*) = 0, 'blocked side: nobody online to follow') from public.get_friend_activities();
select public.send_friend_request('FbAlice')::text as req_blocked \gset
select pg_temp.expect(:'req_blocked'::jsonb->>'error' = 'not_found', 'blocked side gets the generic not_found: ' || :'req_blocked');
select pg_temp.expect(:'req_blocked' not like '%block%', 'the reply does not mention blocking');
select pg_temp.try(format($q$insert into public.direct_messages(from_id,to_id,body) values (%L,%L,'x') returning id::text$q$, :'b', :'a')) as dm_blocked \gset
select pg_temp.expect(:'dm_blocked' like 'ERR%' and :'dm_blocked' not like '%block%', 'blocked side cannot DM, error does not say blocked: ' || :'dm_blocked');
select pg_temp.try(format($q$select public.send_game_invite(%L,'dice','/games/dice/')::text$q$, :'a')) as inv_blocked \gset
select pg_temp.expect(:'inv_blocked' like 'ERR%' and :'inv_blocked' not like '%block%', 'blocked side cannot invite: ' || :'inv_blocked');
select pg_temp.expect(public.create_group_chat('g', array[:'a'::uuid])->>'error' = 'not_friends', 'blocked side cannot pull the blocker into a group');
select pg_temp.expect(pg_temp.try(format($q$with d as (delete from public.friendships where user_a=%L and user_b=%L returning 1) select count(*)::text from d$q$, :'ua', :'ub')) = 'OK:0', 'blocked side cannot delete the row');
select pg_temp.expect(pg_temp.try(format($q$with d as (update public.friendships set status='accepted', blocked_by=null where user_a=%L and user_b=%L returning 1) select count(*)::text from d$q$, :'ua', :'ub')) in ('OK:0', 'ERR 42501 blocked'), 'blocked side cannot alter the row');
select pg_temp.expect(pg_temp.try(format($q$insert into public.friendships(user_a,user_b,requester_id,status) values (%L,%L,%L,'pending') on conflict (user_a,user_b) do update set status='pending', blocked_by=null returning status$q$, :'ua', :'ub', :'b')) like 'ERR%', 'blocked side cannot overwrite the row with an upsert');
select pg_temp.expect(public.unblock_user(:'a')->>'removed' = 'false', 'blocked side cannot unblock (nothing removed)');
select pg_temp.expect(public.block_user(:'a')->>'ok' = 'true', 'blocking back is accepted without changing the first block');
select pg_temp.expect((select count(*) from public.list_my_blocks()) = 0, 'a counter-block does not steal the original');
select pg_temp.expect(pg_temp.try(format($q$select public.submit_player_report(%L,'abuse')::text$q$, :'a')) like 'OK:%ok": true%', 'blocked side can still report');
reset role;
select pg_temp.expect(status = 'blocked' and blocked_by = :'a'::uuid, 'row is still the original block') from public.friendships where user_a = :'ua' and user_b = :'ub';
select pg_temp.expect(count(*) = 0, 'pending invite was cancelled by the block') from public.game_invites where status = 'pending';
select pg_temp.expect(count(*) = 1, 'the old invite is kept as cancelled') from public.game_invites where status = 'cancelled';

-- the blocker can report too
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect(pg_temp.try(format($q$select public.submit_player_report(%L,'abuse')::text$q$, :'b')) like 'OK:%ok": true%', 'blocker can still report');

-- ------------------------------------------------------------------ unblock: no relationship, fresh request from either side
select pg_temp.expect(public.unblock_user(:'b')->>'removed' = 'true', 'blocker unblocks');
select pg_temp.expect(public.unblock_user(:'b')->>'removed' = 'false', 'unblocking twice removes nothing');
select pg_temp.expect((select count(*) from public.friendships) = 0, 'no relationship after unblock (not friends again)');
select pg_temp.expect(count(*) = 0, 'unblock does not bring the old conversation back as a friend') from public.get_friend_activities();
select pg_temp.expect(pg_temp.try(format($q$insert into public.direct_messages(from_id,to_id,body) values (%L,%L,'x') returning id::text$q$, :'a', :'b')) like 'ERR%', 'not friends after unblock: DM refused');
select pg_temp.expect(count(*) = 1, 'old conversation shows in dm_inbox again (history kept)') from public.dm_inbox();
select set_config('request.jwt.claim.sub', :'b', true);
select pg_temp.expect(public.send_friend_request('FbAlice')->>'status' = 'pending', 'blocked-before side can now send a fresh request');
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect(public.send_friend_request('FbBobby')->>'auto_accepted' = 'true', 'crossing request becomes friends');

-- block while a pending request exists (either direction) replaces it; unblock leaves nothing behind
select pg_temp.expect(public.unblock_user(:'b')->>'removed' = 'false', 'friends are not unblockable');
select pg_temp.expect(public.block_user(:'b')->>'ok' = 'true', 'block a friend again');
select pg_temp.expect(public.unblock_user(:'b')->>'ok' = 'true', 'and unblock');
select pg_temp.expect(public.send_friend_request('FbBobby')->>'status' = 'pending', 'blocker can request after unblock');
select pg_temp.expect(public.block_user(:'b')->>'ok' = 'true', 'block while my request is pending');
select pg_temp.expect((select status from public.friendships) = 'blocked', 'pending request became a block');
select pg_temp.expect(public.unblock_user(:'b')->>'ok' = 'true', 'unblock again');
select set_config('request.jwt.claim.sub', :'c', true);
select pg_temp.expect(public.block_user(:'a')->>'ok' = 'true', 'blocking someone with no prior relationship');
select pg_temp.expect((select count(*) from public.list_my_blocks()) = 1, 'listed');
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect(public.send_friend_request('FbCarol')->>'error' = 'not_found', 'blocked-by-stranger gets not_found');

-- privileges
reset role;
select pg_temp.expect(
    not has_function_privilege('anon', 'public.block_user(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.unblock_user(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.list_my_blocks()', 'execute')
    and has_function_privilege('authenticated', 'public.block_user(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.unblock_user(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.list_my_blocks()', 'execute')
    and not has_function_privilege('authenticated', 'public.friendship_block_effects()', 'execute'),
    'rpc privileges');
rollback;
