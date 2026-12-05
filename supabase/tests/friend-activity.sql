-- Run with psql -v ON_ERROR_STOP=1 against a disposable Supabase database.
begin;
select gen_random_uuid() as viewer, gen_random_uuid() as player, gen_random_uuid() as outsider,
       gen_random_uuid() as tab1, gen_random_uuid() as tab2, gen_random_uuid() as tab3 \gset
select least(:'viewer'::uuid,:'player'::uuid) as a, greatest(:'viewer'::uuid,:'player'::uuid) as b \gset
insert into auth.users(id) values (:'viewer'),(:'player'),(:'outsider');
insert into public.profiles(id,nickname,profile_complete) values
  (:'viewer','ActivityViewer',true),(:'player','ActivityPlayer',true),(:'outsider','ActivityOutsider',true);
create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%',message; end if; end; $$;
create function pg_temp.expect_denial(command text) returns void language plpgsql as $$
begin
    execute command;
    raise exception 'Expected access denial: %',command;
exception when insufficient_privilege then return;
end; $$;
select pg_temp.expect(not has_table_privilege('authenticated','public.friend_activity_sessions','select')
    and not has_table_privilege('authenticated','public.friend_activity_sessions','insert')
    and not has_table_privilege('authenticated','public.friendships','truncate')
    and not has_function_privilege('authenticated','public.current_friend_sessions(uuid)','execute')
    and not has_function_privilege('anon','public.get_friend_activities()','execute')
    and not has_function_privilege('anon','public.get_friend_join_target(uuid,uuid)','execute')
    and not exists(select from pg_publication_tables where pubname='supabase_realtime'
                   and schemaname='public' and tablename='friend_activity_sessions'), 'only friend-scoped APIs expose activity');

set local role authenticated;
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab1',1,'offroad','ABCDEF',repeat('A',22),true);
select public.publish_friend_activity(:'tab2',1,null,null,null,true);
do $$ begin
    perform public.publish_friend_activity(gen_random_uuid(),1,'offroad','ABCDEF','#invite-token',true);
    raise exception 'A malformed room handle was accepted';
exception when invalid_parameter_value then null; end; $$;
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=0,'stranger cannot read activity') from public.get_friend_activities();
select pg_temp.expect_denial(format('insert into public.friendships(user_a,user_b,requester_id,status) values (%L,%L,%L,%L)',:'a',:'b',:'viewer','accepted'));
select pg_temp.expect(public.send_friend_request('ActivityPlayer')->>'status'='pending','sent a regular friend request');
select pg_temp.expect_denial('update public.friendships set status=''accepted''');
select pg_temp.expect_denial('update public.friendships set requester_id=case when user_a=auth.uid() then user_b else user_a end');
select pg_temp.expect(count(*)=0,'pending requester cannot read activity') from public.get_friend_activities();
select set_config('request.jwt.claim.sub',:'player',true);
update public.friendships set status='accepted',accepted_at=now() where user_a=:'a' and user_b=:'b';
update public.friendships set status='accepted' where user_a=:'a' and user_b=:'b';
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=1 and bool_and(friend_id=:'player' and game_id='offroad' and can_join
       and status='online' and not(to_jsonb(s) ?| array['room_code','room_fp','session_id'])), 'roster shows game and availability')
    from public.get_friend_activities() s;
select activity_id as initial, online_since as epoch from public.get_friend_activities() \gset
select pg_temp.expect(count(*)=1 and bool_and(game_id='offroad' and room_code='ABCDEF' and room_fp=repeat('A',22)),
    'click rechecks the advertised public room') from public.get_friend_join_target(:'player',:'initial');
select set_config('request.jwt.claim.sub',:'outsider',true);
select pg_temp.expect(count(*)=0,'another account with a copied handle cannot resolve it') from public.get_friend_join_target(:'player',:'initial');
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab1',2,'offroad','ABCDEF',repeat('A',22),true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(bool_and(activity_id=:'initial' and online_since=:'epoch'),'heartbeats keep the displayed handle and login epoch')
    from public.get_friend_activities();
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab1',3,'offroad','234567',repeat('B',22),true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=0,'old handle cannot follow a player to a different room of the same game')
    from public.get_friend_join_target(:'player',:'initial');
select activity_id as current_room from public.get_friend_activities() \gset
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab3',1,'tetris',null,null,true);
select public.publish_friend_activity(:'tab1',4,'offroad','234567',repeat('B',22),true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(bool_and(game_id='tetris' and not can_join and online_since=:'epoch'),'older tab cannot steal game focus with a heartbeat')
    from public.get_friend_activities();
select pg_temp.expect(count(*)=0,'only the currently displayed game is joinable') from public.get_friend_join_target(:'player',:'current_room');
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab3',3,null,null,null,false);
select public.publish_friend_activity(:'tab3',2,'tetris',null,null,true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(bool_and(activity_id=:'current_room' and game_id='offroad'),'closing one session falls back to another; delayed write ignored')
    from public.get_friend_activities();
select set_config('request.jwt.claim.sub',:'player',true);
select public.set_manual_status('dnd');
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(bool_and(status='dnd' and not can_join),'do-not-disturb keeps the game visible and suppresses joins') from public.get_friend_activities();
select pg_temp.expect(count(*)=0,'DND is checked at click time') from public.get_friend_join_target(:'player',:'current_room');
select set_config('request.jwt.claim.sub',:'player',true);
select public.set_manual_status('offline');
select public.publish_friend_activity(:'tab1',5,'offroad','234567',repeat('B',22),true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=0,'invisible player and all devices hidden immediately') from public.get_friend_activities();
select set_config('request.jwt.claim.sub',:'player',true);
select public.set_manual_status('online');
select public.publish_friend_activity(:'tab2',2,null,null,null,true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(bool_and(online_since > :'epoch' and game_id is null and not can_join), 'reappearing starts a fresh online episode outside games')
    from public.get_friend_activities();
select pg_temp.expect(count(*)=0,'going visible does not revive old handles') from public.get_friend_join_target(:'player',:'current_room');
select online_since as epoch2 from public.get_friend_activities() \gset
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab2',3,null,null,null,false);
select public.publish_friend_activity(:'tab3',4,'offroad','ABCDEF',repeat('A',22),true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(bool_and(online_since=:'epoch2'),'navigating between pages preserves the login episode') from public.get_friend_activities();
select activity_id as active_room from public.get_friend_activities() \gset
reset role;
update public.friend_activity_sessions set updated_at=statement_timestamp()-interval '2 minutes',
    last_online_at=statement_timestamp()-interval '2 minutes' where user_id=:'player';
set local role authenticated;
select pg_temp.expect(count(*)=0,'disconnected clients expire') from public.get_friend_activities();
select pg_temp.expect(count(*)=0,'expired room cannot be resolved') from public.get_friend_join_target(:'player',:'active_room');
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab3',5,'offroad','ABCDEF',repeat('A',22),true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(bool_and(online_since > :'epoch2' and activity_id<>:'active_room'),'return after expiry rotates login and room handle')
    from public.get_friend_activities();
select activity_id as last_room from public.get_friend_activities() \gset
insert into public.friendships(user_a,user_b,requester_id,status,blocked_by) values (:'a',:'b',:'viewer','blocked',:'viewer')
    on conflict (user_a,user_b) do update set requester_id=excluded.requester_id,status=excluded.status,blocked_by=excluded.blocked_by;
select pg_temp.expect(count(*)=0,'blocker cannot read presence or follow old room') from public.get_friend_join_target(:'player',:'last_room');
select set_config('request.jwt.claim.sub',:'player',true);
delete from public.friendships where user_a=:'a' and user_b=:'b';
-- With 2026-12-06-friend-blocks.sql the blocked party cannot even read the row (count 0); before it, it can (count 1, still blocked).
select pg_temp.expect(count(*)=0 or bool_and(status='blocked'),'blocked party cannot unblock by deleting the row') from public.friendships;
reset role;
select pg_temp.expect(count(*)=1 and bool_and(status='blocked' and blocked_by=:'viewer'::uuid),'the block row survives the blocked party delete') from public.friendships where user_a=:'a' and user_b=:'b';
set local role authenticated;
select set_config('request.jwt.claim.sub',:'player',true);
select pg_temp.expect_denial('update public.friendships set status=''accepted'',blocked_by=null');
select pg_temp.expect(public.send_friend_request('ActivityViewer')->>'error' in ('blocked','not_found'),'crossed request cannot remove block');
select set_config('request.jwt.claim.sub',:'viewer',true);
delete from public.friendships where user_a=:'a' and user_b=:'b';
select pg_temp.expect(count(*)=0,'blocker may clear their own block') from public.friendships;
select public.send_friend_request('ActivityPlayer');
select set_config('request.jwt.claim.sub',:'player',true);
delete from public.friendships where user_a=:'a' and user_b=:'b';
select pg_temp.expect(count(*)=0,'recipient may decline a request') from public.friendships;
select public.send_friend_request('ActivityViewer');
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(public.send_friend_request('ActivityPlayer')->>'auto_accepted'='true','crossed requests may accept');
delete from public.friendships where user_a=:'a' and user_b=:'b';
select pg_temp.expect(count(*)=0,'unfriend immediately revokes old room access') from public.get_friend_join_target(:'player',:'last_room');
rollback;
