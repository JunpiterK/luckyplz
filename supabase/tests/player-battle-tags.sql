-- Nicknames are globally unique since 2026-12-05-unique-nicknames.sql, so every fixture below uses its own
-- nickname, and the 'taken' assertions need that migration (run this file after it).
-- Run with psql -v ON_ERROR_STOP=1 on a disposable local Supabase database
-- after the BattleTag migration. Rows roll back; the sequence advances.
begin;
select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as c, gen_random_uuid() as d \gset
insert into auth.users(id) values (:'a'), (:'b'), (:'c'), (:'d');

create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin
    if ok is not true then raise exception '%', message; end if;
end;
$$;
create function pg_temp.expect_setup_error(nick text, base text, expected text) returns void language plpgsql as $$
begin
    begin
        perform public.finish_player_setup(nick, null, null, null, base);
    exception when others then
        if sqlerrm = expected then return; end if;
        raise;
    end;
    raise exception 'Expected setup error %', expected;
end;
$$;

select last_value as seq_before from public.player_battle_tag_seq \gset
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select public.get_my_battle_tag() as tag_a \gset
select pg_temp.expect(:'tag_a' ~ '^[A-Z][a-z]+[A-Z][a-z]+#[1-9][0-9]{5,18}$', 'signup issued a compound English tag before nickname setup');
select pg_temp.expect(bool_and(base ~ '^[A-Z][a-z]+[A-Z][a-z]+$') and count(distinct base)>10,
    'suggestions provide diverse valid English bases')
    from (select public.suggest_battle_tag_name() as base from generate_series(1,64)) picks;
reset role;
select pg_temp.expect(last_value = :'seq_before', 'suggestions did not allocate IDs') from public.player_battle_tag_seq;
set local role authenticated;
select pg_temp.expect(not has_table_privilege(current_user, 'public.account_battle_tags', 'select')
                  and not has_table_privilege(current_user, 'public.account_battle_tags', 'update')
                  and not has_table_privilege(current_user, 'public.reserved_nicknames', 'delete')
                  and not has_sequence_privilege(current_user, 'public.player_battle_tag_seq', 'update'),
                     'members cannot rewrite issued identities or reserved names');
insert into public.profiles(id,nickname) values (:'a','BattleTagFixture');
-- Older clients upsert just the id and nickname on each save.
insert into public.profiles(id,nickname) values (:'a','BattleTagFixture')
    on conflict (id) do update set nickname = excluded.nickname;
select pg_temp.expect((select battle_tag = :'tag_a' from public.profiles where id = :'a'), 'profile reused signup tag');
do $$
begin
    begin
        update public.profiles set battle_tag = 'Lucky#99999999' where id = auth.uid();
        raise exception 'account owner could overwrite the BattleTag';
    exception when check_violation then
        if sqlerrm <> 'battle_tag_immutable' then raise; end if;
    end;
end;
$$;

select set_config('request.jwt.claim.sub', :'b', true);
select public.get_my_battle_tag() as original_b \gset
select pg_temp.expect(split_part(:'tag_a','#',2) <> split_part(:'original_b','#',2), 'different accounts received different numbers');
-- Nicknames are unique since 2026-12-05-unique-nicknames.sql: the fixture name is already in use.
select pg_temp.expect((select reason = 'taken' from public.check_nickname_available('battletagfixture')), 'shared nickname rejected');
select pg_temp.expect((select reason = 'reserved' from public.check_nickname_available('Admin')), 'reserved nickname blocked');
select pg_temp.expect_setup_error('BattleTagFixtureB', 'AB', 'battle_tag_invalid');
select pg_temp.expect_setup_error('BattleTagFixtureB', 'Ｐixel', 'battle_tag_invalid');
select pg_temp.expect_setup_error('BattleTagFixtureB', '9Pilot', 'battle_tag_invalid');
select pg_temp.expect_setup_error('BattleTagFixtureB', 'Pixel Pilot', 'battle_tag_invalid');
select pg_temp.expect_setup_error('BattleTagFixtureB', 'Admin99', 'battle_tag_reserved');
select pg_temp.expect_setup_error('Admin', 'PocketPilot7', 'nickname_reserved');
select pg_temp.expect(public.get_my_battle_tag() = :'original_b' and not exists (select from public.profiles where id=auth.uid()),
    'failed profile creation rolled back name selection');
select public.finish_player_setup('BattleTagFixtureB', 'private@example.test', null, null, 'PocketPilot7')->>'battle_tag' as tag_b \gset
select pg_temp.expect(:'tag_b' = 'PocketPilot7#' || split_part(:'original_b','#',2), 'confirmed custom base retained original number');
select pg_temp.expect(public.finish_player_setup('BattleTagFixtureB','private@example.test',null,null,'PocketPilot7')->>'id'=:'b', 'identical replay is safe');
select pg_temp.expect_setup_error('BattleTagFixtureB', 'StormWren', 'battle_tag_locked');
select pg_temp.expect_setup_error('NewNick', null, 'battle_tag_locked');
insert into public.profiles(id,nickname) values (:'b','BattleTagFixtureB')
    on conflict (id) do update set nickname = excluded.nickname;
select pg_temp.expect(public.get_my_battle_tag()=:'tag_b', 'legacy upsert preserved a confirmed custom base');

set local role anon;
select pg_temp.expect(count(*)=1 and bool_and(p.id=:'a'), 'public lookup by nickname ignores case and finds one account') from public.find_public_players('BATTLETAGFIXTURE') p;
select pg_temp.expect(count(*)=1 and bool_and(p.id=:'b' and p.battle_tag=:'tag_b'
       and not (to_jsonb(p) ?| array['email','role','updated_at'])), 'public lookup preserves case without returning private fields')
    from public.find_public_players(lower(:'tag_b')) p;
select pg_temp.expect(count(*)=0, 'unpublished account stays absent from lookup') from public.find_public_players(:'original_b');
select pg_temp.expect(count(*)=0, 'search input wildcards are literal') from public.find_public_players('%');
set local role authenticated;

select set_config('request.jwt.claim.sub', :'c', true);
select pg_temp.expect(public.send_friend_request('BattleTagFixture')->>'ok' = 'true', 'a unique nickname resolves to exactly one account');
select pg_temp.expect(public.send_friend_request(lower(:'tag_b'))->>'ok' = 'true', 'exact case-insensitive BattleTag');
select pg_temp.expect((select count(*) = 1 from public.friendships where :'b' in (user_a,user_b)), 'correct account received request');
select pg_temp.expect(public.send_friend_request(:'tag_b')->>'error' = 'already_requested', 'retry preserves friendship');
select set_config('request.jwt.claim.sub', :'b', true);
update public.profiles set nickname = 'BattleTagRenamed' where id = auth.uid();
select pg_temp.expect((select battle_tag = :'tag_b' from public.profiles where id = auth.uid()), 'renaming kept tag');
select set_config('request.jwt.claim.sub', :'c', true);
select pg_temp.expect(public.send_friend_request('BATTLETAGRENAMED')->>'error' = 'already_requested', 'unique legacy name');
select pg_temp.expect(public.send_friend_request('Lucky#99999999999999999999')->>'error' = 'not_found', 'oversized numeric input');
select public.get_my_battle_tag() as original_c \gset
select pg_temp.expect(public.finish_player_setup('DefaultTag',null,null,null,null)->>'battle_tag'=:'original_c', 'null kept the initial name');
select set_config('request.jwt.claim.sub', :'d', true);
select pg_temp.expect(split_part(public.finish_player_setup('DefaultTagD',null,null,null,'PocketPilot7')->>'battle_tag','#',1)='PocketPilot7',
    'different members may pick the same BattleTag base (but not the same nickname)');
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect_setup_error('DefaultTag', null, 'nickname_taken');
reset role;
update public.profiles set banned_at=now() where id=:'c';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'c', true);
select pg_temp.expect(public.send_friend_request(:'tag_a')->>'error'='blocked', 'banned accounts cannot send friend requests through the RPC');
reset role;
select pg_temp.expect(not has_function_privilege('anon','public.get_my_battle_tag()','execute')
    and not has_function_privilege('anon','public.suggest_battle_tag_name()','execute')
    and not has_function_privilege('anon','public.finish_player_setup(text,text,text,text,text)','execute'),
    'anonymous cannot finish setup, suggest names or read an unpublished tag');
delete from public.profiles where id=:'b';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'b', true);
select pg_temp.expect_setup_error('RecreatedProfile', 'AnotherName', 'battle_tag_locked');
select pg_temp.expect(public.finish_player_setup('RecreatedProfile',null,null,null,null)->>'battle_tag'=:'tag_b', 'recreated profile kept permanent identity');
reset role;
do $$
begin
    begin
        update public.account_battle_tags set battle_tag = 'Lucky#99999999' where user_id = auth.uid();
        raise exception 'maintenance update could reassign a tag';
    exception when check_violation then
        if sqlerrm <> 'battle_tag_immutable' then raise; end if;
    end;
    begin
        insert into public.account_battle_tags(user_id,battle_tag) values (gen_random_uuid(),'Lucky#１２３４５６');
        raise exception 'registry accepted non-ASCII digits';
    exception when check_violation then null;
    end;
end;
$$;
rollback;
