-- Run with psql -v ON_ERROR_STOP=1 against a disposable Supabase-like database that has the baseline
-- schema and 2026-12-06-profile-column-privacy.sql. Rolled back at the end.
-- Proves: anon and authenticated can read only the public profiles columns (by name, with *, with
-- RETURNING); the own row comes back through get_my_profile(); the client write paths (update, upsert
-- without RETURNING) still work; find_public_players still works; admins keep their RPC view; a hiding
-- friend looks exactly like an offline one in the friend roster and in send_game_invite; presence (heartbeat,
-- status switch) never writes profiles, so the physical order of an unordered anon scan carries no signal;
-- while the caller appears offline a DM / group read mark is ignored server-side.
begin;
select gen_random_uuid() as me, gen_random_uuid() as hid, gen_random_uuid() as off, gen_random_uuid() as onl,
       gen_random_uuid() as adm, gen_random_uuid() as fresh, gen_random_uuid() as ban, gen_random_uuid() as fresh2 \gset
insert into auth.users(id, email) values (:'me','me@example.test'), (:'hid','hid@example.test'), (:'off','off@example.test'),
       (:'onl','onl@example.test'), (:'adm','adm@example.test'), (:'fresh','fresh@example.test'), (:'ban','ban@example.test'), (:'fresh2','fresh2@example.test');
insert into public.profiles(id, nickname, email, profile_complete) values
    (:'me','PcpMe','me@example.test',true), (:'hid','PcpHider','hid@example.test',true), (:'off','PcpOffline','off@example.test',true),
    (:'onl','PcpOnline','onl@example.test',true), (:'adm','PcpAdmin','adm@example.test',true), (:'ban','PcpBanned','ban@example.test',true);
insert into public.profile_presence(user_id, manual_status, last_seen_at) values (:'hid', 'offline', now() - interval '3 days')
    on conflict (user_id) do update set manual_status = excluded.manual_status, last_seen_at = excluded.last_seen_at;
update public.profiles set role = 'super_admin' where id = :'adm';
update public.profiles set banned_at = now(), ban_reason = 'secret reason' where id = :'ban';
insert into public.friendships(user_a,user_b,requester_id,status,accepted_at)
  select least(:'me'::uuid, x), greatest(:'me'::uuid, x), :'me', 'accepted', now() from (values (:'hid'::uuid),(:'off'::uuid),(:'onl'::uuid)) v(x);

create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', message; end if; end; $$;
-- true when the statement is refused with insufficient_privilege (42501) for the current role
create function pg_temp.denied(q text) returns boolean language plpgsql as $$
begin execute q; return false;
exception when insufficient_privilege then return true; end; $$;

create function pg_temp.raises(q text, msg text) returns boolean language plpgsql as $$
begin execute q; return false;
exception when others then return sqlerrm = msg; end; $$;

-- ---- anon and authenticated: private columns are closed, public ones open -------------------------------
do $$
declare r text; c text;
begin
    foreach r in array array['anon','authenticated'] loop
        execute format('set local role %I', r);
        foreach c in array array['email','manual_status','last_seen_at','updated_at','role','banned_at','banned_by',
                                 'ban_reason','nickname_needs_change','*'] loop
            if not pg_temp.denied('select ' || c || ' from public.profiles') then
                raise exception '% can read profiles.%', r, c;
            end if;
            if not pg_temp.denied('select id from public.profiles where ' || case when c = '*' then 'email' else c end || ' is not null') then
                raise exception '% can filter on profiles.%', r, c;
            end if;
        end loop;
        if pg_temp.denied('select id, nickname, battle_tag, avatar_url, bio, profile_complete, created_at, nickname_key from public.profiles') then
            raise exception '% lost a public column', r;
        end if;
        if pg_temp.denied('select count(*) from public.profiles') then raise exception '% cannot count profiles', r; end if;
        reset role;
    end loop;
end
$$;
select pg_temp.expect(has_table_privilege('service_role','public.profiles','select'), 'service_role keeps full access');

-- ---- find_public_players still serves /u/ and the room cards ----------------------------------------------
set local role anon;
select pg_temp.expect(count(*) = 1, 'anon finds a player by nickname') from public.find_public_players('PcpHider');
select battle_tag as hid_tag from public.find_public_players('PcpHider') \gset
select pg_temp.expect(count(*) = 1, 'anon finds a player by battle tag') from public.find_public_players(:'hid_tag');
reset role;

-- ---- own row through get_my_profile; nobody else's -----------------------------------------------------------
set local role anon;
select pg_temp.expect(pg_temp.denied($q$select public.get_my_profile()$q$), 'anon cannot call get_my_profile');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'hid', true);
select pg_temp.expect(public.get_my_profile()->>'manual_status' = 'offline' and public.get_my_profile()->>'email' = 'hid@example.test'
    and public.get_my_profile()->>'role' = 'user' and public.get_my_profile() ? 'last_seen_at' and public.get_my_profile() ? 'updated_at',
    'a member reads their own private columns through get_my_profile');
select pg_temp.expect(not (public.get_my_profile() ? 'ban_reason') and not (public.get_my_profile() ? 'banned_by'),
    'moderator fields are not returned');
select set_config('request.jwt.claim.sub', :'adm', true);
select pg_temp.expect(public.get_my_profile()->>'role' = 'super_admin' and public.get_my_profile()->>'id' = :'adm',
    'get_my_profile returns only the caller''s row (role for the admin gate)');
select set_config('request.jwt.claim.sub', :'fresh', true);
select pg_temp.expect(public.get_my_profile() is null, 'no row yet -> null');
reset role;

-- ---- client write paths -----------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'me', true);
update public.profiles set bio = 'hello' where id = :'me';
-- saveProfile: UPDATE ... RETURNING id for an existing row (email is written, never read)
update public.profiles set nickname = 'PcpMe', email = 'me@example.test', avatar_url = null, bio = 'via update', profile_complete = true
    where id = :'me' returning id;
-- An upsert reads EXCLUDED.<column>, which needs SELECT on that column: refused for email, so the client does not use it
select pg_temp.expect(pg_temp.denied($q$insert into public.profiles(id, nickname, email) values (auth.uid(), 'PcpMe', 'x@example.test')
    on conflict (id) do update set email = excluded.email$q$), 'an upsert that reads EXCLUDED.email is refused');
select pg_temp.expect(pg_temp.denied('update public.profiles set bio = bio where id = ''' || :'me' || ''' returning email'),
    'RETURNING a private column is refused (client must not use .select() after a write)');
select pg_temp.expect(public.get_my_profile()->>'bio' = 'via update', 'own-row read-back after an update');
select set_config('request.jwt.claim.sub', :'fresh', true);
update public.profiles set nickname = 'PcpFresh' where id = :'fresh' returning id;   -- 0 rows: no profile yet
insert into public.profiles(id, nickname, email, profile_complete) values (:'fresh', 'PcpFresh', 'fresh@example.test', true);
select pg_temp.expect(public.get_my_profile()->>'nickname' = 'PcpFresh', 'a plain insert creates the first row');
select set_config('request.jwt.claim.sub', :'fresh2', true);
select pg_temp.expect((public.finish_player_setup('PcpFresh2', null, null, null, null)->>'profile_complete')::boolean,
    'finish_player_setup still runs for a client');
reset role;

-- ---- policies / triggers that used to read private columns as the caller -------------------------------------
insert into public.nickname_changes(user_id, old_nickname, new_nickname) values (:'onl', 'a', 'b');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'me', true);
select pg_temp.expect(count(*) = 0, 'a normal member does not see another member''s nickname_changes (and the policies do not error)') from public.nickname_changes where user_id = :'onl';
select set_config('request.jwt.claim.sub', :'adm', true);
select pg_temp.expect(count(*) >= 1, 'an admin still reads nickname_changes') from public.nickname_changes where user_id = :'onl';
reset role;

-- ---- admin RPC keeps the private view for admins only -----------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm', true);
select pg_temp.expect(count(*) = 1 and bool_and(manual_status = 'offline' and email = 'hid@example.test' and last_seen_at is not null),
    'admin_list_users still shows email, status and last seen to an admin') from public.admin_list_users('PcpHider', 5, 0);
select set_config('request.jwt.claim.sub', :'me', true);
select pg_temp.expect(pg_temp.raises($q$select * from public.admin_list_users('Pcp', 5, 0)$q$, 'not_admin'),
    'a normal member cannot use admin_list_users');
reset role;

-- ---- friend roster: a hider is exactly as invisible as an offline friend ----------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'hid', true);
select public.publish_friend_activity(gen_random_uuid(), 1, null, null, null, true);
select set_config('request.jwt.claim.sub', :'onl', true);
select public.publish_friend_activity(gen_random_uuid(), 1, null, null, null, true);
select set_config('request.jwt.claim.sub', :'me', true);
select pg_temp.expect(count(*) = 1 and bool_and(friend_id = :'onl'::uuid and status = 'online'),
    'the roster shows only the visible friend: the hider and the offline friend are both absent')
    from public.get_friend_activities();
reset role;

-- ---- invitations: no oracle ---------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'me', true);
select public.send_game_invite(:'hid', 'dice', '/games/dice/') as inv_hider \gset
select public.send_game_invite(:'off', 'dice', '/games/dice/') as inv_off \gset
select pg_temp.expect(exists (select 1 from public.game_invites where id = :'inv_hider' and from_id = :'me' and status = 'pending')
    and exists (select 1 from public.game_invites where id = :'inv_off' and from_id = :'me' and status = 'pending'),
    'the sender sees the same pending row for a hiding and for an offline friend');
select pg_temp.expect(pg_temp.denied($q$insert into public.game_invites(from_id,to_id,game_type,game_url) values (auth.uid(), auth.uid(), 'dice', '/games/dice/')$q$),
    'clients still cannot insert game_invites directly');
reset role;

-- ---- the private presence table is closed to every API role ---------------------------------------------------
do $$
declare r text;
begin
    foreach r in array array['anon','authenticated'] loop
        execute format('set local role %I', r);
        if not pg_temp.denied('select * from public.profile_presence') then raise exception '% can read profile_presence', r; end if;
        if not pg_temp.denied('update public.profile_presence set manual_status = ''online''') then raise exception '% can write profile_presence', r; end if;
        reset role;
    end loop;
end
$$;
select pg_temp.expect(not has_table_privilege('service_role','public.profile_presence','select')
    and (select relrowsecurity from pg_class where oid = 'public.profile_presence'::regclass), 'RLS on, no grants');

-- ---- row-order side channel: presence must not write profiles ------------------------------------------------------
-- Rows come back in physical (heap) order and every UPDATE moves a row, so a heartbeat that rewrote only visible
-- members' rows would tell a hider from an active member to anybody holding the anon key.
set local enable_indexscan = off; set local enable_indexonlyscan = off; set local enable_bitmapscan = off;
set local role anon;
select string_agg(id::text, ',') as order0 from (select id, nickname from public.profiles) s \gset
reset role;
select string_agg(ctid::text, ',' order by id) as ctid0 from public.profiles \gset
insert into public.profile_presence(user_id,last_seen_at) values (:'onl', now() - interval '1 hour'), (:'me', now() - interval '1 hour')
    on conflict (user_id) do update set last_seen_at = excluded.last_seen_at;
select last_seen_at as seen_onl0 from public.profile_presence where user_id = :'onl' \gset
select last_seen_at as seen_hid0 from public.profile_presence where user_id = :'hid' \gset
select pg_sleep(0.02);
select set_config('test.onl', :'onl', true), set_config('test.me', :'me', true), set_config('test.hid', :'hid', true), set_config('test.off', :'off', true);
do $$
declare uid text; i int;
begin
    for i in 1..6 loop
        foreach uid in array array[current_setting('test.onl'), current_setting('test.me'), current_setting('test.hid'), current_setting('test.off')] loop
            perform set_config('request.jwt.claim.sub', uid, true);
            set local role authenticated;
            perform public.presence_heartbeat();
            reset role;
        end loop;
    end loop;
end
$$;

set local role anon;
select string_agg(id::text, ',') as order1 from (select id, nickname from public.profiles) s \gset
reset role;
select pg_temp.expect(:'order0' = :'order1', 'an unordered anon scan returns the same order after heartbeats by visible members and by a hider');
select pg_temp.expect((select string_agg(ctid::text, ',' order by id) from public.profiles) = :'ctid0', 'no heartbeat rewrote a profiles row');
select pg_temp.expect((select last_seen_at from public.profile_presence where user_id = :'onl') > :'seen_onl0'::timestamptz,
    'a visible member heartbeat still stamps last_seen_at (private table)');
select pg_temp.expect((select last_seen_at from public.profile_presence where user_id = :'hid') = :'seen_hid0'::timestamptz,
    'a hider heartbeat stamps nothing');

-- status switches (set_manual_status) must not move a profiles row either
set local role authenticated;
select set_config('request.jwt.claim.sub', :'onl', true);
select public.set_manual_status('dnd'); select public.set_manual_status('offline'); select public.set_manual_status('online');
select set_config('request.jwt.claim.sub', :'hid', true);
select public.set_manual_status('online'); select public.set_manual_status('offline');
reset role;
set local role anon;
select string_agg(id::text, ',') as order2 from (select id, nickname from public.profiles) s \gset
reset role;
select pg_temp.expect(:'order0' = :'order2' and (select string_agg(ctid::text, ',' order by id) from public.profiles) = :'ctid0',
    'status switches never move a profiles row');
select pg_temp.expect((select manual_status from public.profile_presence where user_id = :'hid') = 'offline'
    and (select manual_status from public.profile_presence where user_id = :'onl') = 'online', 'the switches landed in profile_presence');
select pg_temp.expect((select manual_status from public.profiles where id = :'hid') is distinct from 'offline',
    'the dead profiles.manual_status column is never written');

-- positive control: a deliberate profile edit DOES change the scan order, so the comparison above can fail
update public.profiles set bio = 'order control' where id = (select (string_to_array(:'order0', ','))[1]::uuid);
set local role anon;
select string_agg(id::text, ',') as order3 from (select id, nickname from public.profiles) s \gset
reset role;
select pg_temp.expect(:'order0' <> :'order3', 'control: editing a profile moves its row (the test can detect a moved row)');
reset enable_indexscan; reset enable_indexonlyscan; reset enable_bitmapscan;

-- ---- read marks are ignored while the caller appears offline ----------------------------------------------------------
insert into public.friendships(user_a,user_b,requester_id,status,accepted_at)
    values (least(:'onl'::uuid,:'hid'::uuid), greatest(:'onl'::uuid,:'hid'::uuid), :'onl', 'accepted', now());
insert into public.direct_messages(from_id,to_id,body) values (:'onl', :'hid', 'unread 1'), (:'onl', :'hid', 'unread 2');
insert into public.direct_messages(from_id,to_id,body) values (:'hid', :'onl', 'to the sender');
select gen_random_uuid() as room \gset
insert into public.chat_rooms(id,name,owner_id) values (:'room', 'PcpRoom', :'onl');
insert into public.chat_members(room_id,user_id,role,last_read_at) values
    (:'room', :'onl', 'owner', now() - interval '2 days'), (:'room', :'hid', 'member', now() - interval '2 days');
select last_read_at as lr0 from public.chat_members where room_id = :'room' and user_id = :'hid' \gset
set local role authenticated;
select set_config('request.jwt.claim.sub', :'hid', true);
select public.set_manual_status('offline');
select string_agg(ctid::text, ',' order by ctid) as dc0 from public.direct_messages where to_id = :'hid' \gset
select ctid::text as cc0 from public.chat_members where room_id = :'room' and user_id = :'hid' \gset
-- direct update path (what lpSocial does) and the RPC path (mark_group_chat_read)
update public.direct_messages set read_at = now() where to_id = :'hid' and from_id = :'onl' and read_at is null;
update public.chat_members set last_read_at = now() where room_id = :'room' and user_id = :'hid';
select public.mark_group_chat_read(:'room');
-- The ignored attempts must not rewrite the rows either: a moved row would tell the other side that someone just read it.
select pg_temp.expect((select string_agg(ctid::text, ',' order by ctid) from public.direct_messages where to_id = :'hid') = :'dc0',
    'a hidden reader leaves the message rows physically untouched');
select pg_temp.expect((select ctid::text from public.chat_members where room_id = :'room' and user_id = :'hid') = :'cc0',
    'a hidden reader leaves the membership row physically untouched');
select pg_temp.expect((select count(*) from public.direct_messages where to_id = :'hid' and read_at is not null) = 0,
    'a hidden receiver cannot mark a DM read (silently ignored, no error)');
select pg_temp.expect((select last_read_at from public.chat_members where room_id = :'room' and user_id = :'hid') = :'lr0'::timestamptz,
    'a hidden member cannot advance chat_members.last_read_at, directly or through mark_group_chat_read');
-- other columns of the same row still update (only the read mark is held)
update public.chat_members set muted = true where room_id = :'room' and user_id = :'hid';
select pg_temp.expect((select muted from public.chat_members where room_id = :'room' and user_id = :'hid'), 'a hidden member can still change other chat_members columns');
-- the client flush: after the status change committed, the same writes land
select public.set_manual_status('online');
update public.direct_messages set read_at = now() where to_id = :'hid' and from_id = :'onl' and read_at is null;
select public.mark_group_chat_read(:'room');
select pg_temp.expect((select count(*) from public.direct_messages where to_id = :'hid' and read_at is not null) = 2,
    'once visible again the held DM marks are written');
select pg_temp.expect((select last_read_at from public.chat_members where room_id = :'room' and user_id = :'hid') > :'lr0'::timestamptz,
    'once visible again the group read mark advances');
-- a hider's guard applies to the hider only: the visible sender can still mark what the hider sent
select set_config('request.jwt.claim.sub', :'onl', true);
update public.direct_messages set read_at = now() where to_id = :'onl' and read_at is null;
select pg_temp.expect((select count(*) from public.direct_messages where to_id = :'onl' and read_at is not null) = 1, 'a visible member marks reads normally');
reset role;

-- ---- realtime never streams profiles -------------------------------------------------------------------------------
select pg_temp.expect(not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'profiles'),
    'profiles is not in the realtime publication');
rollback;
