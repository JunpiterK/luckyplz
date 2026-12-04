-- Run on a disposable Supabase database after the room-card migration.
begin;
select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as c \gset
insert into auth.users(id) values (:'a'), (:'b'), (:'c');
insert into public.profiles(id,nickname,profile_complete) values (:'a','RoomMember',true),(:'b','RoomMemberB',true),(:'c','NewMember',false);
insert into public.friendships(user_a,user_b,requester_id,status) values(least(:'a'::uuid,:'b'::uuid),greatest(:'a'::uuid,:'b'::uuid),:'a','accepted');
create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', message; end if; end; $$;

set local role authenticated;
select set_config('request.jwt.claim.sub',:'a',true);
select public.issue_room_member_card(repeat('A',22),'p'||repeat('a',20)) as card \gset
select pg_temp.expect(public.issue_room_member_card(repeat('A',22),'p'||repeat('a',20))=:'card','repeat issued same live card');
select pg_temp.expect(not has_table_privilege(current_user,'public.room_member_cards','select')
    and not has_table_privilege(current_user,'public.game_invites','update'),'only scoped RPCs may write invite data or read cards');
select set_config('request.jwt.claim.sub',:'b',true);
select pg_temp.expect(count(*)=1 and bool_and(user_id=:'a' and player_id='p'||repeat('a',20)
    and battle_tag=(select battle_tag from public.profiles where id=:'a')), 'signed PID can be matched to canonical member')
    from public.resolve_room_member_cards(repeat('A',22),array[:'card'::uuid]);
select pg_temp.expect(count(*)=0, 'wrong room cannot resolve a card') from public.resolve_room_member_cards(repeat('B',22),array[:'card'::uuid]);
select pg_temp.expect(count(*)=0, 'oversized batch refused') from public.resolve_room_member_cards(repeat('A',22),array_fill(:'card'::uuid,array[33]));

select set_config('request.jwt.claim.sub',:'a',true);
select public.send_game_invite(:'b','offroad','/r/ABCDEF?g=offroad#k=sample') from generate_series(1,4);
select public.send_game_invite(:'b','offroad','https://luckyplz.com/r/ABCDEF?g=offroad#k=sample') as inv \gset
select pg_temp.expect(count(*)=1, 'only one pending after repeated sends') from public.game_invites where from_id=:'a' and status='pending';
select set_config('request.jwt.claim.sub',:'b',true);
select pg_temp.expect(public.respond_game_invite(:'inv','accept')->>'game_url'='/r/ABCDEF?g=offroad#k=sample','accepted invite retains safe room secret');
select set_config('request.jwt.claim.sub',:'a',true);
select public.send_game_invite(:'b','offroad','/games/offroad/?room=123456') as inv2 \gset
do $$ begin
    begin
        perform public.send_game_invite(gen_random_uuid(),'offroad','https://example.test/games/offroad/');
        raise exception 'external URL was accepted';
    exception when raise_exception then if sqlerrm <> 'invalid_game_url' then raise; end if; end;
end; $$;
select set_config('request.jwt.claim.sub',:'b',true);
select pg_temp.expect(public.respond_game_invite(:'inv2','accept')->>'ok'='true','accepted history can repeat');
select set_config('request.jwt.claim.sub',:'c',true);
do $$ begin
    begin
        perform public.issue_room_member_card(repeat('A',22),'p'||repeat('a',20));
        raise exception 'incomplete profile received a card';
    exception when raise_exception then if sqlerrm <> 'profile_unavailable' then raise; end if; end;
end; $$;
reset role;
select pg_temp.expect(not has_function_privilege('anon','public.resolve_room_member_cards(text,uuid[])','execute')
    and not has_function_privilege('anon','public.issue_room_member_card(text,text)','execute'),'anonymous RPC privileges restricted');
update public.room_member_cards set expires_at=now()-interval '1 second' where card_id=:'card';
set local role authenticated;
select set_config('request.jwt.claim.sub',:'a',true);
select pg_temp.expect(count(*)=0,'expired card cannot resolve') from public.resolve_room_member_cards(repeat('A',22),array[:'card'::uuid]);
select pg_temp.expect(public.issue_room_member_card(repeat('A',22),'p'||repeat('a',20))<>:'card','expired card rotated');
rollback;
