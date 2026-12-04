-- Run with psql -v ON_ERROR_STOP=1 against a disposable Supabase database,
-- after 2026-12-04-friend-activity.sql and 2026-12-05-friend-visibility.sql.
begin;
select gen_random_uuid() as viewer, gen_random_uuid() as player, gen_random_uuid() as tab1, gen_random_uuid() as tab2 \gset
select least(:'viewer'::uuid,:'player'::uuid) as a, greatest(:'viewer'::uuid,:'player'::uuid) as b \gset
insert into auth.users(id) values (:'viewer'),(:'player');
insert into public.profiles(id,nickname,profile_complete) values
  (:'viewer','VisViewer',true),(:'player','VisPlayer',true);
insert into public.friendships(user_a,user_b,requester_id,status,accepted_at)
  values (:'a',:'b',:'viewer','accepted',now());
create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%',message; end if; end; $$;

set local role authenticated;
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab1',1,'offroad','ABCDEF',repeat('A',22),true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=1 and bool_and(game_id='offroad' and can_join and status='online'),'online friend shows game and join')
    from public.get_friend_activities();
select activity_id as visible_room from public.get_friend_activities() \gset
select pg_temp.expect(count(*)=1,'online friend room resolves') from public.get_friend_join_target(:'player',:'visible_room');

-- do-not-disturb: status only, no game, no join target
select set_config('request.jwt.claim.sub',:'player',true);
select public.set_manual_status('dnd');
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=1 and bool_and(status='dnd' and game_id is null and not can_join),'dnd hides game and join')
    from public.get_friend_activities();
select pg_temp.expect(count(*)=0,'dnd revokes the old room handle') from public.get_friend_join_target(:'player',:'visible_room');

-- an old client / stale tab keeps publishing a room while dnd
select set_config('request.jwt.claim.sub',:'player',true);
select public.publish_friend_activity(:'tab1',2,'offroad','ABCDEF',repeat('A',22),true);
select public.publish_friend_activity(:'tab2',1,'tetris',null,null,true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=1 and bool_and(status='dnd' and game_id is null and not can_join),'old client cannot leak a game under dnd')
    from public.get_friend_activities();
reset role;
select pg_temp.expect(count(*)=0,'dnd sessions are stored without game or room')
    from public.friend_activity_sessions where user_id=:'player' and (game_id is not null or room_code is not null);
set local role authenticated;

-- back to online: the room shows again
select set_config('request.jwt.claim.sub',:'player',true);
select public.set_manual_status('online');
select public.publish_friend_activity(:'tab1',3,'offroad','ABCDEF',repeat('A',22),true);
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=1 and bool_and(game_id='offroad' and can_join and status='online'),'online again restores the game')
    from public.get_friend_activities();

-- appear offline: nothing at all
select set_config('request.jwt.claim.sub',:'player',true);
select public.set_manual_status('offline');
select set_config('request.jwt.claim.sub',:'viewer',true);
select pg_temp.expect(count(*)=0,'offline friend is invisible') from public.get_friend_activities();
rollback;
