-- Run with psql -v ON_ERROR_STOP=1 against a disposable Supabase-like database that has the baseline schema and
-- 2026-12-06-security-hardening.sql. Rolled back at the end. If the ops-stats migration is installed, the
-- lp_stat_ingest checks run too (they are skipped otherwise).
-- Proves each attack that was reproduced against the old schema now fails, and the client's real paths still work:
--   DM recipient forging sender/body/attachment, client-chosen timestamps and read state, banned DM sender,
--   chat message edit/erase, member role self-promotion, external attachment/avatar URLs, profiles.email spoof,
--   direct profile_complete, anonymous bingo_winners forgery, DM/chat flooding, broken kick/delete RPCs,
--   stats ingest forgery and flooding.
begin;
select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as c, gen_random_uuid() as d,
       gen_random_uuid() as bnd \gset
insert into auth.users(id, email) values (:'a', 'a@example.test'), (:'b', 'b@example.test'), (:'c', 'c@example.test'),
       (:'d', 'd@example.test'), (:'bnd', 'banned@example.test');
insert into public.profiles(id, nickname, profile_complete) values
    (:'a', 'SecAlice', true), (:'b', 'SecBob', true), (:'c', 'SecCarol', true), (:'d', 'SecDave', true), (:'bnd', 'SecBanned', true);
update public.profiles set banned_at = now() where id = :'bnd';
insert into public.friendships(user_a, user_b, requester_id, status, accepted_at)
select least(x, y), greatest(x, y), x, 'accepted', now()
  from (values (:'a'::uuid, :'b'::uuid), (:'b'::uuid, :'c'::uuid), (:'bnd'::uuid, :'a'::uuid)) v(x, y);

create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', message; end if; end; $$;
-- true when running the statement raises an error whose message or SQLSTATE contains pat
create function pg_temp.fails(stmt text, pat text) returns boolean language plpgsql as $$
begin
    execute stmt;
    return false;
exception when others then
    return sqlerrm like '%' || pat || '%' or sqlstate = pat;
end; $$;

-- A (friend of B) sends B a message; B is the recipient and the attacker.
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
insert into public.direct_messages(from_id, to_id, body) values (:'a', :'b', 'hello bob');
reset role;
select id as mid from public.direct_messages where from_id = :'a' and to_id = :'b' order by id desc limit 1 \gset

-- ---- DB-01 / A2: the recipient cannot rewrite what they received -----------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'b', true);
select pg_temp.expect(pg_temp.fails(format('update public.direct_messages set from_id=%L where id=%s', :'d', :'mid'), '42501'),
    'recipient cannot change from_id');
select pg_temp.expect(pg_temp.fails(format('update public.direct_messages set body=%L where id=%s', 'forged', :'mid'), '42501'),
    'recipient cannot change body');
select pg_temp.expect(pg_temp.fails(format('update public.direct_messages set attachment_url=%L where id=%s', 'javascript:alert(1)', :'mid'), '42501'),
    'recipient cannot change attachment_url');
select pg_temp.expect(pg_temp.fails(format('update public.direct_messages set thread_id=gen_random_uuid(), created_at=now() where id=%s', :'mid'), '42501'),
    'recipient cannot change thread_id or created_at');
-- ... but marking read still works (what lpSocial.js does)
update public.direct_messages set read_at = now() where from_id = :'a' and to_id = :'b' and read_at is null;
reset role;
select pg_temp.expect(read_at is not null and from_id = :'a' and body = 'hello bob', 'read_at update works, message intact')
    from public.direct_messages where id = :'mid';

-- ---- DB-02: timestamps and read state are server-owned ---------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
insert into public.direct_messages(from_id, to_id, body, created_at, read_at) values (:'a', :'b', 'future', '2099-01-01', now());
reset role;
select pg_temp.expect(created_at < now() + interval '1 minute' and read_at is null, 'DM created_at forced, read_at cleared')
    from public.direct_messages where body = 'future';

-- ---- DB-03 / RT-10: a banned account cannot DM friends -----------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'bnd', true);
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,body) values (%L,%L,%L)', :'bnd', :'a', 'spam'), 'row-level security'),
    'banned user cannot send a DM');
reset role;
select pg_temp.expect(not exists (select from public.direct_messages where body = 'spam'), 'no banned DM stored');
-- the friend DM path itself still works for an active user
set local role authenticated;
select set_config('request.jwt.claim.sub', :'b', true);
insert into public.direct_messages(from_id, to_id, body) values (:'b', :'a', 'reply from bob');
-- and a stranger still cannot be messaged
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,body) values (%L,%L,%L)', :'b', :'d', 'hi stranger'), 'not_friends'),
    'DM to a non-friend is rejected');
reset role;

-- delete-for-everyone (author, 5 minute window) used to fail on the body_or_attach CHECK
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect((public.delete_dm(:'mid'::bigint)->>'ok')::boolean, 'author can delete their DM');
reset role;
select pg_temp.expect(deleted_at is not null and body is null, 'DM soft-deleted') from public.direct_messages where id = :'mid';

-- ---- DB-06 / A5 / CI-04: attachments must live in our own bucket, in the sender's folder, as images ----------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://attacker.example/pixel.gif?u=1', 'image/gif'), 'invalid_attachment_url'), 'external attachment url rejected');
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://evilproject123.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '/x.png', 'image/png'), 'invalid_attachment_url'),
    'another supabase project is rejected');
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'c' || '/x.png', 'image/png'), 'invalid_attachment_url'),
    'someone else''s folder is rejected');
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '/x.svg', 'image/svg+xml'), 'invalid_attachment_type'),
    'svg is rejected');
insert into public.direct_messages(from_id, to_id, attachment_url, attachment_type, attachment_size, attachment_name)
values (:'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '/0b0f-%EA%B0%80photo.png',
        'image/png', 1234, 'photo.png');
-- path traversal / encoded separators / empty or dot segments must not smuggle another user's file into my message
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '/../' || :'c' || '/x.png', 'image/png'), 'invalid_attachment_url'),
    '.. segment rejected');
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '/%2e%2e/' || :'c' || '/x.png', 'image/png'), 'invalid_attachment_url'),
    'encoded .. rejected');
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '/..%2F' || :'c' || '%2Fx.png', 'image/png'), 'invalid_attachment_url'),
    'encoded slash rejected');
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '/./x.png', 'image/png'), 'invalid_attachment_url'),
    '. segment rejected');
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '//x.png', 'image/png'), 'invalid_attachment_url'),
    'empty segment rejected');
select pg_temp.expect(pg_temp.fails(format('insert into public.direct_messages(from_id,to_id,attachment_url,attachment_type) values (%L,%L,%L,%L)',
    :'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || upper(:'a') || '/x.png', 'image/png'), 'invalid_attachment_url'),
    'folder must match the sender exactly');
reset role;

-- deleting an attachment message queues the file for purge (the SQL cannot delete storage objects itself)
select id as amid from public.direct_messages where from_id = :'a' and attachment_url is not null order by id desc limit 1 \gset
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect((public.delete_dm(:'amid'::bigint)->>'ok')::boolean, 'author can delete an attachment DM');
reset role;
select pg_temp.expect(exists (select 1 from public.lp_attachment_purge where path = :'a' || '/0b0f-%EA%B0%80photo.png'), 'deleted attachment queued for purge');
select pg_temp.expect(not has_table_privilege('authenticated', 'public.lp_attachment_purge', 'select'), 'purge queue is not readable by clients');

-- a banned or chat-muted account cannot erase its own messages (evidence); the banned DM below was inserted by the owner role
insert into public.direct_messages(from_id, to_id, body) values (:'bnd', :'a', 'banned evidence');
select id as bmid from public.direct_messages where body = 'banned evidence' \gset
set local role authenticated;
select set_config('request.jwt.claim.sub', :'bnd', true);
select pg_temp.expect(pg_temp.fails(format('select public.delete_dm(%s)', :'bmid'), 'not_allowed'), 'banned user cannot delete their DM');
reset role;
select pg_temp.expect(body = 'banned evidence' and deleted_at is null, 'banned DM is intact') from public.direct_messages where id = :'bmid';
insert into public.direct_messages(from_id, to_id, body) values (:'c', :'b', 'muted evidence');
select id as mmid from public.direct_messages where body = 'muted evidence' \gset
insert into public.player_sanctions(target_id, kind, reason, ends_at) values (:'c', 'chat_mute', 'test', now() + interval '1 hour');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'c', true);
select pg_temp.expect(pg_temp.fails(format('select public.delete_dm(%s)', :'mmid'), 'not_allowed'), 'chat-muted user cannot delete their DM');
reset role;
select pg_temp.expect(body = 'muted evidence', 'muted DM is intact') from public.direct_messages where id = :'mmid';
update public.player_sanctions set lifted_at = now() where target_id = :'c' and kind = 'chat_mute';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'c', true);
select pg_temp.expect((public.delete_dm(:'mmid'::bigint)->>'ok')::boolean, 'delete works again once the mute is lifted');
reset role;

-- ---- group chat: DB-04 / DB-07 / DB-11 / DB-12 --------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'b', true);
select public.create_group_chat('Sec group', array[:'a'::uuid, :'c'::uuid]) as result \gset
select :'result'::jsonb->>'room_id' as room \gset
insert into public.chat_messages(room_id, from_id, body, created_at) values (:'room', :'b', 'owner says hi', '2099-01-01');
select set_config('request.jwt.claim.sub', :'a', true);
insert into public.chat_messages(room_id, from_id, body) values (:'room', :'a', 'member says hi');
select pg_temp.expect(pg_temp.fails(format('update public.chat_messages set body=%L where from_id=%L', 'edited', :'a'), '42501'),
    'chat message cannot be edited by direct UPDATE');
select pg_temp.expect(pg_temp.fails(format('delete from public.chat_messages where from_id=%L', :'a'), '42501'),
    'chat message cannot be hard-deleted by its author');
select pg_temp.expect(pg_temp.fails(format('update public.chat_members set role=%L where user_id=%L', 'owner', :'a'), '42501'),
    'member cannot promote themselves');
select pg_temp.expect(pg_temp.fails(format('update public.chat_members set joined_at=%L where user_id=%L', '1999-01-01', :'a'), '42501'),
    'member cannot rewrite joined_at');
update public.chat_members set last_read_at = now() where room_id = :'room' and user_id = :'a';   -- what the client does
select pg_temp.expect(pg_temp.fails(format('update public.chat_rooms set last_message_at=%L where id=%L', '2099-01-01', :'room'), '42501'),
    'room last_message_at cannot be set by clients');
-- DB-11: the moderation RPCs work now (owner = b)
select set_config('request.jwt.claim.sub', :'b', true);
select pg_temp.expect((public.kick_group_chat_member(:'room'::uuid, :'c'::uuid)->>'ok')::boolean, 'owner can kick a member');
select id as gmid from public.chat_messages where from_id = :'a' and room_id = :'room' limit 1 \gset
select pg_temp.expect((public.delete_group_msg(:'gmid'::bigint)->>'ok')::boolean, 'owner can delete a member message');
reset role;
-- a chat-muted member cannot erase their own message; the room owner can still moderate it
insert into public.chat_messages(room_id, from_id, body) values (:'room', :'a', 'member evidence');
select id as gevid from public.chat_messages where body = 'member evidence' \gset
insert into public.player_sanctions(target_id, kind, reason, ends_at) values (:'a', 'chat_mute', 'test', now() + interval '1 hour');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect(pg_temp.fails(format('select public.delete_group_msg(%s)', :'gevid'), 'not_allowed'), 'muted member cannot delete their group message');
select set_config('request.jwt.claim.sub', :'b', true);
select pg_temp.expect((public.delete_group_msg(:'gevid'::bigint)->>'ok')::boolean, 'owner can still delete a muted member message');
reset role;
update public.player_sanctions set lifted_at = now() where target_id = :'a' and kind = 'chat_mute';
select pg_temp.expect(created_at < now() + interval '1 minute', 'chat created_at forced') from public.chat_messages where body = 'owner says hi';
select pg_temp.expect(last_message_at < now() + interval '1 minute', 'room not pinned to the future') from public.chat_rooms where id = :'room';
select pg_temp.expect(role = 'member', 'role unchanged') from public.chat_members where room_id = :'room' and user_id = :'a';
select pg_temp.expect(not exists (select from public.chat_members where room_id = :'room' and user_id = :'c'), 'kick worked');

-- flood limits (counted against the sender; far above human use)
set local role authenticated;
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect(pg_temp.fails($q$
    insert into public.direct_messages(from_id, to_id, body)
    select auth.uid(), '$q$ || :'b' || $q$'::uuid, 'f' || g from generate_series(1, 60) g$q$, 'rate_limited'),
    'DM flood is cut off');
select pg_temp.expect(pg_temp.fails($q$
    insert into public.chat_rooms(name, owner_id) select 'r' || g, auth.uid() from generate_series(1, 12) g$q$, 'rate_limited'),
    'room creation is capped per day');
reset role;

-- ---- profiles: A4 / DB-09 / A5 ---------------------------------------------------------------------------------------
select gen_random_uuid() as n1, gen_random_uuid() as n2 \gset
insert into auth.users(id, email) values (:'n1', 'real@example.test'), (:'n2', 'real2@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'n1', true);
insert into public.profiles(id, nickname, email, profile_complete, avatar_url)
values (:'n1', 'SecNew1', 'someone.else@gmail.com', true, 'https://evil.example/track.gif?u=1');
reset role;
select pg_temp.expect(email = 'real@example.test', 'profile email is taken from auth.users') from public.profiles where id = :'n1';
select pg_temp.expect(not profile_complete, 'a directly inserted profile is never complete') from public.profiles where id = :'n1';
select pg_temp.expect(avatar_url is null, 'untrusted avatar host is dropped') from public.profiles where id = :'n1';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'n1', true);
update public.profiles set profile_complete = true, email = 'x@y.example', bio = 'ok' where id = :'n1';
update public.profiles set avatar_url = 'http://k.kakaocdn.net/dn/abc/img_110x110.jpg' where id = :'n1';
reset role;
select pg_temp.expect(not profile_complete and email = 'real@example.test' and bio = 'ok', 'direct UPDATE cannot complete the profile or change email')
    from public.profiles where id = :'n1';
select pg_temp.expect(avatar_url = 'https://k.kakaocdn.net/dn/abc/img_110x110.jpg', 'kakao avatar is upgraded to https and kept')
    from public.profiles where id = :'n1';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'n1', true);
update public.profiles set avatar_url = 'https://lh3.googleusercontent.com/a/ACg8ocJ=s96-c' where id = :'n1';
update public.profiles set avatar_url = 'javascript:alert(1)' where id = :'n1';
reset role;
select pg_temp.expect(avatar_url is null, 'javascript: avatar is dropped') from public.profiles where id = :'n1';
-- the real setup path still completes the profile
set local role authenticated;
select set_config('request.jwt.claim.sub', :'n2', true);
select public.finish_player_setup('SecNew2', 'real2@example.test', 'https://lh3.googleusercontent.com/a/x=s96-c', null, null) as r \gset
reset role;
select pg_temp.expect(profile_complete and avatar_url like 'https://lh3.googleusercontent.com/%', 'finish_player_setup still completes and keeps a Google avatar')
    from public.profiles where id = :'n2';

-- ---- DB-05 / RT-09: bingo_winners ---------------------------------------------------------------------------------
set local role anon;
select pg_temp.expect(pg_temp.fails($q$insert into public.bingo_winners(room_code, nickname, at_draw, lines) values ('v2-ABCD23', 'FAKE', 1, 1)$q$, 'row-level security'),
    'v2 room codes cannot be written');
select pg_temp.expect(pg_temp.fails($q$insert into public.bingo_winners(room_code, nickname, at_draw, lines) values ('ABCD23', '<img src=x onerror=alert(1)>', 1, 1)$q$, 'invalid_nickname'),
    'markup nickname rejected');
insert into public.bingo_winners(room_code, nickname, at_draw, lines) values ('ABCD23', 'Legit', 12, 1);   -- v1 path still works
select pg_temp.expect(pg_temp.fails($q$insert into public.bingo_winners(room_code, nickname, at_draw, lines) select 'FLOOD1', 'n' || g, 1, 1 from generate_series(1, 100) g$q$, 'rate_limited'),
    'per-room row cap');
select pg_temp.expect(pg_temp.fails($q$update public.bingo_winners set nickname = 'x'$q$, '42501'), 'anon cannot update');
reset role;
select pg_temp.expect(not exists (select from public.bingo_winners where room_code like 'v2-%'), 'no v2 rows');

-- ---- stats ingest (only when the ops-stats migration is installed) ------------------------------------------------
do $ops$
declare v uuid := gen_random_uuid(); n int; good text := encode(sha256(convert_to('s3cret-key', 'UTF8')), 'hex');
begin
    if to_regclass('public.lp_hits') is null or to_regclass('public.lp_stat_secret') is null then
        raise notice 'ops stats not installed: lp_stat_ingest checks skipped';
        return;
    end if;
    -- open mode (no key row): rows land, budget applies
    set local role anon;
    perform public.lp_stat_ingest(jsonb_build_object('id', gen_random_uuid(), 'sid', gen_random_uuid(), 'vid', v, 'path', '/a'));
    reset role;
    if (select count(*) from public.lp_hits h where h.vid = v) <> 1 then raise exception 'open mode ingest failed'; end if;
    set local role anon;
    for i in 1..450 loop
        perform public.lp_stat_ingest(jsonb_build_object('id', gen_random_uuid(), 'sid', gen_random_uuid(), 'vid', v, 'path', '/f'));
    end loop;
    reset role;
    select count(*) into n from public.lp_hits h where h.vid = v;
    if n > 400 then raise exception 'per-visitor budget not enforced: %', n; end if;
    if (select prosrc not like '%v_keyed%' from pg_proc where proname = 'lp_stat_ingest' and pronamespace = 'public'::regnamespace) then
        raise exception 'lp_stat_ingest lacks the key check';
    end if;
    -- keyed mode
    insert into public.lp_stat_secret(id, key_hash) values (1, good) on conflict (id) do update set key_hash = excluded.key_hash;
    set local role anon;
    perform public.lp_stat_ingest(jsonb_build_object('id', gen_random_uuid(), 'sid', gen_random_uuid(), 'vid', gen_random_uuid(), 'path', '/forged'));
    perform public.lp_stat_ingest(jsonb_build_object('id', gen_random_uuid(), 'sid', gen_random_uuid(), 'vid', gen_random_uuid(), 'path', '/forged', 'k', 'wrong'));
    perform public.lp_stat_ingest(jsonb_build_object('id', gen_random_uuid(), 'sid', gen_random_uuid(), 'vid', gen_random_uuid(), 'path', '/signed', 'k', 's3cret-key'));
    reset role;
    if exists (select from public.lp_hits where path = '/forged') then raise exception 'forged hit stored in keyed mode'; end if;
    if not exists (select from public.lp_hits where path = '/signed') then raise exception 'signed hit rejected'; end if;
    -- a keyed call is not subject to the global per-minute cap (an outsider cannot fill it: unkeyed calls are rejected)
    set local role anon;
    for i in 1..1600 loop
        perform public.lp_stat_ingest(jsonb_build_object('id', gen_random_uuid(), 'sid', gen_random_uuid(), 'vid', gen_random_uuid(), 'path', '/burst', 'k', 's3cret-key'));
    end loop;
    reset role;
    select count(*) into n from public.lp_hits where path = '/burst';
    if n <> 1600 then raise exception 'keyed burst was cut by the global cap: %', n; end if;
    -- while per-visitor caps still bind keyed calls
    set local role anon;
    for i in 1..450 loop
        perform public.lp_stat_ingest(jsonb_build_object('id', gen_random_uuid(), 'sid', gen_random_uuid(), 'vid', 'aaaaaaaa-0000-4000-8000-000000000001', 'path', '/one', 'k', 's3cret-key'));
    end loop;
    reset role;
    select count(*) into n from public.lp_hits where path = '/one';
    if n > 400 then raise exception 'per-visitor cap not applied to keyed calls: %', n; end if;
    set local role anon;
    begin perform 1 from public.lp_stat_secret; raise exception 'anon can read lp_stat_secret'; exception when insufficient_privilege then null; end;
    reset role;
end $ops$;

-- ---- storage: the chat-attachments listing is scoped (only when the harness has storage.objects with RLS) ----------
select (to_regprocedure('storage.foldername(text)') is not null
        and coalesce((select relrowsecurity from pg_class where oid = 'storage.objects'::regclass), false)) as havestor \gset
\if :havestor
select pg_temp.expect(not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
        and qual ilike '%chat-attachments%' and qual !~* '(auth[.]uid|foldername|owner)'), 'broad storage SELECT policy is gone');
insert into storage.objects(bucket_id, name) values
    ('chat-attachments', :'a' || '/s1.png'), ('chat-attachments', :'c' || '/s2.png'), ('chat-attachments', :'d' || '/s3.png');
insert into public.direct_messages(from_id, to_id, attachment_url, attachment_type)
values (:'a', :'b', 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/' || :'a' || '/s1.png', 'image/png');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'b', true);     -- b received a's image
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'chat-attachments') = 1
    and exists (select 1 from storage.objects where name = :'a' || '/s1.png'), 'DM counterpart lists only the sender''s attachment');
select set_config('request.jwt.claim.sub', :'d', true);     -- d is a stranger to a and c, owns s3
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'chat-attachments') = 1
    and exists (select 1 from storage.objects where name = :'d' || '/s3.png'), 'a stranger lists only their own files');
select set_config('request.jwt.claim.sub', :'a', true);
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'chat-attachments') = 1, 'uploader lists their own files');
reset role;
set local role anon;
select pg_temp.expect((select count(*) from storage.objects where bucket_id = 'chat-attachments') = 0, 'anonymous listing returns nothing');
reset role;
\else
\echo storage RLS harness not present: storage checks skipped
\endif

-- ---- catalog: no table keeps two permissive INSERT policies where one has weaker checks than the other ------------
select pg_temp.expect(not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'direct_messages' and cmd = 'INSERT' and permissive = 'PERMISSIVE'
    group by tablename having count(*) > 1), 'direct_messages has a single INSERT policy');

rollback;
