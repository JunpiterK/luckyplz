-- Run with psql -v ON_ERROR_STOP=1 on a disposable local Supabase database after
-- 2026-12-05-unique-nicknames.sql (and the BattleTag migration it follows). The privileged-columns migration
-- (2026-12-05-profile-privileged-columns.sql) is expected too: the cooldown-bypass checks rely on it.
-- Rows roll back; the BattleTag sequence advances.
begin;
select gen_random_uuid() as a, gen_random_uuid() as b, gen_random_uuid() as c, gen_random_uuid() as d,
       gen_random_uuid() as e, gen_random_uuid() as f \gset
insert into auth.users(id, created_at) values (:'a', now() - interval '5 days'), (:'b', now() - interval '4 days'),
    (:'c', now() - interval '3 days'), (:'d', now() - interval '2 days'), (:'e', now() - interval '1 day'), (:'f', now());

-- profiles.nickname_needs_change is not readable by the API roles any more (2026-12-06 column privacy), so the
-- assertions that run under SET ROLE authenticated read it as the owner.
create function pg_temp.flag(u uuid) returns boolean language sql security definer as
$$ select nickname_needs_change from public.profiles where id = u $$;
create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin
    if ok is not true then raise exception '%', message; end if;
end;
$$;
-- Runs a statement and requires it to fail with a message starting with `expected`.
create function pg_temp.expect_error(stmt text, expected text) returns void language plpgsql as $$
begin
    begin
        execute stmt;
    exception when others then
        if sqlerrm like expected || '%' then return; end if;
        raise exception 'Expected "%" but got "%" for: %', expected, sqlerrm, stmt;
    end;
    raise exception 'Expected "%" but statement succeeded: %', expected, stmt;
end;
$$;
create function pg_temp.reason(candidate text) returns text language sql as $$
    select coalesce(reason, 'ok') from public.check_nickname_available(candidate);
$$;
create function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claim.sub', uid::text, true);
end;
$$;

-- ---- catalogue of accepted and refused names (no accounts involved yet) ----
set local role authenticated;
select pg_temp.as_user(:'a');
select pg_temp.expect(pg_temp.reason(v) = 'ok', 'accepts ' || v) from unnest(array[
    'Minsu', 'minsu_01', 'a-b', '12', U&'\00C7a\011Flar', U&'Nguy\1EC5n', U&'\D55C\AE00\C774\B984', U&'\BBFC\C218',
    U&'\3072\3089\304C\306A\30AB\30BF\30AB\30CA\6F22\5B57', U&'\6C11\79C0', U&'\041F\0440\0438\0432\0435\0442',
    U&'\0645\062D\0645\062F', U&'\0939\093F\0928\094D\0926\0940', U&'\0E44\0E17\0E22', U&'\0E40\0E01\0E21\0E2A\0E4C',
    U&'\+020BB7\91CE\5BB6',U&'\FF2D\FF49\FF4E\FF53\FF55'  -- full-width "Minsu" normalises to Latin
]) v;
select pg_temp.expect(pg_temp.reason(v) = 'invalid', 'refuses invalid ' || quote_literal(v)) from unnest(array[
    'a', 'ab cd', ' ab', 'ab ', 'abcdefghijklmnopqrstu', '__', '--', '-_',
    U&'ab\200Dcd', U&'ab\200Ccd', U&'ab\202Ecd', U&'ab\200Bcd', U&'ab\FEFFcd',    U&'smile\D83D\DE00', 'a<b', 'a.b', 'a@b', U&'\0301ab', U&'ab_\0301', U&'ab\0301\0301\0301\0301',
    U&'\0E31\0E01', U&'\0E01_\0E31', U&'\3099\304B', U&'\FF0A\FF0A'
]) v;
select pg_temp.expect(pg_temp.reason(null) = 'invalid', 'refuses null');
select pg_temp.expect(pg_temp.reason(v) = 'mixed_script', 'refuses mixed ' || quote_literal(v)) from unnest(array[
    U&'\0430lex', U&'p\0430ypal', U&'minsu\BBFC\C218', U&'\BBFC\C218abc', U&'\6C11\D55C', U&'abc\6F22\5B57',
    U&'\0645\062Dabc', U&'abc\0E44\0E17\0E22', U&'\0939abc', U&'\0E01\0939', U&'a\0E31', U&'\041F\0430a'
]) v;
select pg_temp.expect(pg_temp.reason(v) = 'reserved', 'reserved ' || v) from unnest(array[
    'admin', 'Admin', U&'\FF21\FF24\FF2D\FF29\FF2E', 'LuckyPlz', U&'\AD00\B9AC\C790'
]) v;

-- Reserved names are also compared on a confusable skeleton (Cyrillic look-alikes, Latin diacritics).
select pg_temp.expect(pg_temp.reason(v) = 'reserved', 'reserved by look-alike ' || quote_literal(v)) from unnest(array[
    U&'\0430\0440\0456',                      -- Cyrillic a-p-i for "api"
    U&'\0442\0435\0455\0442',                 -- Cyrillic t-e-s-t for "test"
    U&'\00C1dmin', U&'\00E1dm\00EEn'           -- Latin with diacritics for "admin"
]) v;
select pg_temp.expect(pg_temp.reason(v) = 'ok', 'look-alike filter leaves ordinary names alone: ' || v) from unnest(array[
    U&'\0442\0435\0441\0442\043E',           -- Cyrillic "testo"-like word that is not reserved
    'apis', 'Tester', U&'\00C9mile'
]) v;
-- Combining marks: at most 3 after a letter (Thai and Arabic carry up to 3 legitimately).
select pg_temp.expect(pg_temp.reason(v) = 'ok', 'three marks are fine ' || quote_literal(v)) from unnest(array[
    U&'\0E01\0E34\0E49\0E4C', U&'\0628\064B\064C\064D'
]) v;
select pg_temp.expect(pg_temp.reason(v) = 'invalid', 'four stacked marks refused ' || quote_literal(v)) from unnest(array[
    U&'\0E01\0E34\0E49\0E4C\0E47', U&'\0628\064B\064C\064D\064E', U&'\0E01\0E34\0E49\0E4C\0E47\0E01'
]) v;

-- ---- first setup: unique, normalised, distinct error codes -------------------
select public.finish_player_setup('Minsu', null, null, null, null) -> 'nickname' as nick_a \gset
select pg_temp.expect(:'nick_a' = '"Minsu"', 'user a took Minsu');
select pg_temp.expect(pg_temp.reason('Minsu') = 'ok', 'own current name stays available');
select pg_temp.as_user(:'b');
select pg_temp.expect(pg_temp.reason('minsu') = 'taken', 'case-insensitive taken');
select pg_temp.expect(pg_temp.reason(U&'\FF2D\FF49\FF4E\FF53\FF55') = 'taken', 'full-width taken');
select pg_temp.expect_error($q$select public.finish_player_setup('MINSU', null, null, null, null)$q$, 'nickname_taken');
select pg_temp.expect_error($q$select public.finish_player_setup('a b', null, null, null, null)$q$, 'nickname_invalid');
select pg_temp.expect_error($q$select public.finish_player_setup(U&'\0430lex', null, null, null, null)$q$, 'nickname_mixed_script');
select pg_temp.expect_error($q$select public.finish_player_setup('admin', null, null, null, null)$q$, 'nickname_reserved');
select pg_temp.expect_error($q$select public.finish_player_setup(null, null, null, null, null)$q$, 'nickname_invalid');
-- A failed setup must not lock the BattleTag or leave a profile behind.
reset role;
select pg_temp.expect(not exists (select 1 from public.profiles where id = :'b'), 'failed setup left no profile');
select pg_temp.expect(not (select setup_locked from public.account_battle_tags where user_id = :'b'), 'failed setup kept tag editable');
set local role authenticated;
select pg_temp.as_user(:'b');
select public.finish_player_setup(U&'\FF2E\FF4F\FF56\FF41', null, null, null, null) -> 'nickname' as nick_b \gset
select pg_temp.expect(:'nick_b' = '"Nova"', 'setup stores the NFKC form');

-- ---- profile edit path (direct upsert): first change free, then 30 days -------
select pg_temp.as_user(:'c');
select public.finish_player_setup('Carrot', null, null, null, null);
select pg_temp.expect(public.nickname_cooldown_remaining() = 0, 'no cooldown before the first change');
update public.profiles set nickname = 'Carrot2' where id = :'c';
select pg_temp.expect((select nickname from public.profiles where id = :'c') = 'Carrot2', 'first change is free');
select pg_temp.expect(public.nickname_cooldown_remaining() between 30*86400 - 60 and 30*86400, 'cooldown starts after a change');
select pg_temp.expect_error($q$update public.profiles set nickname = 'Carrot3' where id = current_setting('request.jwt.claim.sub')::uuid$q$, 'nickname_cooldown:');
-- The upsert the /me/ page sends must report the same cooldown (and a missing user cannot dodge it).
select pg_temp.expect_error(format($q$insert into public.profiles(id, nickname, profile_complete) values (%L, 'Carrot4', true)
    on conflict (id) do update set nickname = excluded.nickname, profile_complete = true$q$, :'c'), 'nickname_cooldown:');
select pg_temp.expect(nickname = 'Carrot2', 'cooldown kept the name') from public.profiles where id = :'c';
-- Cooldown bypass attempts: pretend to be a brand-new profile again.
update public.profiles set profile_complete = false where id = :'c';
select pg_temp.expect(profile_complete, 'a client cannot flip profile_complete back to false') from public.profiles where id = :'c';
select pg_temp.expect_error($q$update public.profiles set nickname = 'Carrot3', profile_complete = false where id = current_setting('request.jwt.claim.sub')::uuid$q$, 'nickname_cooldown:');
select pg_temp.expect_error(format($q$insert into public.profiles(id, nickname, profile_complete) values (%L, 'Carrot5', false)
    on conflict (id) do update set nickname = excluded.nickname, profile_complete = excluded.profile_complete$q$, :'c'), 'nickname_cooldown:');
select pg_temp.expect(nickname = 'Carrot2' and profile_complete, 'bypass attempts changed nothing') from public.profiles where id = :'c';
-- Even if profile_complete were reset by someone else, an account with nickname history is not "first setup".
reset role;
update public.profiles set profile_complete = false where id = :'c';
set local role authenticated;
select pg_temp.as_user(:'c');
select pg_temp.expect_error($q$update public.profiles set nickname = 'Carrot3' where id = current_setting('request.jwt.claim.sub')::uuid$q$, 'nickname_cooldown:');
reset role;
update public.profiles set profile_complete = true where id = :'c';
set local role authenticated;
select pg_temp.as_user(:'c');
-- Bio edits through the same upsert keep working inside the cooldown.
insert into public.profiles(id, nickname, bio, profile_complete) values (:'c', 'Carrot2', 'hello', true)
    on conflict (id) do update set nickname = excluded.nickname, bio = excluded.bio, profile_complete = true;
select pg_temp.expect((select bio from public.profiles where id = :'c') = 'hello', 'bio upsert inside cooldown');
-- The error carries the next allowed time.
do $$
declare d text; m text;
begin
    begin update public.profiles set nickname = 'Carrot3' where id = current_setting('request.jwt.claim.sub')::uuid;
    exception when others then get stacked diagnostics d = pg_exception_detail, m = message_text; end;
    if d !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$' or m !~ '^nickname_cooldown:\d+$' then
        raise exception 'cooldown error lacks next-allowed time: % / %', m, d;
    end if;
end $$;

-- ---- released names are held 30 days; the owner may take them back ----------
select pg_temp.as_user(:'d');
select public.finish_player_setup('Dora', null, null, null, null);
select pg_temp.expect(pg_temp.reason('carrot') = 'held', 'Carrot is held after Carrot2 was taken');
select pg_temp.expect_error($q$update public.profiles set nickname = 'carrot' where id = current_setting('request.jwt.claim.sub')::uuid$q$, 'nickname_held');
select pg_temp.as_user(:'c');
select pg_temp.expect(pg_temp.reason('Carrot') = 'ok', 'previous owner can take the held name back');
reset role;
update public.nickname_changes set changed_at = now() - interval '31 days' where user_id = :'c';
set local role authenticated;
select pg_temp.as_user(:'c');
select pg_temp.expect(public.nickname_cooldown_remaining() = 0, 'cooldown lapses after 30 days');
update public.profiles set nickname = 'Carrot' where id = :'c';
select pg_temp.expect((select nickname from public.profiles where id = :'c') = 'Carrot', 'owner took the held name back');
reset role;
select pg_temp.expect(not exists (select 1 from public.nickname_holds where nickname_key = 'carrot'), 'take-back ends the hold');
select pg_temp.expect(exists (select 1 from public.nickname_holds where nickname_key = 'carrot2' and user_id = :'c'), 'the abandoned name is now held');
-- A lapsed hold frees the name for someone else.
update public.nickname_holds set held_until = now() - interval '1 minute' where nickname_key = 'carrot2';
set local role authenticated;
select pg_temp.as_user(:'d');
select pg_temp.expect(pg_temp.reason('Carrot2') = 'ok', 'expired hold releases the name');

-- ---- case folding beyond ASCII (accented Latin, Cyrillic) -----------------------
reset role;
select gen_random_uuid() as g, gen_random_uuid() as h \gset
insert into auth.users(id) values (:'g'), (:'h');
set local role authenticated;
select pg_temp.as_user(:'g');
select public.finish_player_setup(U&'\00C9mile', null, null, null, null);
select pg_temp.as_user(:'h');
select pg_temp.expect(pg_temp.reason(U&'\00E9mile') = 'taken', 'accented lowercase variant is taken');
select pg_temp.expect(pg_temp.reason(U&'\00C9MILE') = 'taken', 'accented uppercase variant is taken');
select pg_temp.expect_error($q$select public.finish_player_setup(U&'\00E9mile', null, null, null, null)$q$, 'nickname_taken');
select pg_temp.as_user(:'g');
select pg_temp.expect((select count(*) from public.find_public_players(U&'\00E9MILE')) = 1, 'lookup folds accents-case');
reset role;
select gen_random_uuid() as i, gen_random_uuid() as j \gset
insert into auth.users(id) values (:'i'), (:'j');
set local role authenticated;
select pg_temp.as_user(:'i');
select public.finish_player_setup(U&'\0418\0432\0430\043D', null, null, null, null);   -- Cyrillic "Ivan"
select pg_temp.as_user(:'j');
select pg_temp.expect(pg_temp.reason(U&'\0438\0432\0430\043D') = 'taken', 'Cyrillic case variant is taken');
select pg_temp.expect_error($q$select public.finish_player_setup(U&'\0418\0412\0410\041D', null, null, null, null)$q$, 'nickname_taken');
select pg_temp.expect_error($q$select public.finish_player_setup(U&'\0430\0440\0456', null, null, null, null)$q$, 'nickname_reserved');
select pg_temp.as_user(:'d');

-- ---- lookups -----------------------------------------------------------------
select pg_temp.expect((select count(*) from public.find_public_players('MINSU')) = 1, 'find by nickname ignores case');
select pg_temp.expect((select count(*) from public.find_public_players(U&'\FF2D\FF49\FF4E\FF53\FF55')) = 1, 'find by full-width nickname');
select pg_temp.expect((select id from public.find_public_players(' minsu ')) = :'a', 'find trims');
select battle_tag as tag_a from public.profiles where id = :'a' \gset
select pg_temp.expect((select id from public.find_public_players(:'tag_a')) = :'a', 'BattleTag lookup unchanged');
select pg_temp.expect((select id from public.find_public_players(lower(:'tag_a'))) = :'a', 'BattleTag lookup is case-insensitive');
select pg_temp.expect((select count(*) from public.find_public_players('Minsu#999999')) = 0, 'unknown tag finds nothing');

-- ---- forced re-pick (duplicate flagged by the migration) --------------------
reset role;
select set_config('request.jwt.claim.sub', '', true);  -- operator edit: no JWT subject
update public.profiles set nickname_needs_change = true where id = :'d';
set local role authenticated;
select pg_temp.as_user(:'d');
select pg_temp.expect(public.nickname_cooldown_remaining() = 0, 'flagged users are never on cooldown');
-- Clients cannot clear or set the flag without picking a new name.
update public.profiles set nickname_needs_change = false where id = :'d';
select pg_temp.expect(pg_temp.flag(:'d'), 'flag survives a direct clear');
update public.profiles set bio = 'still flagged' where id = :'d';
select pg_temp.expect(pg_temp.flag(:'d'), 'flag survives other edits');
select pg_temp.as_user(:'c');
update public.profiles set nickname_needs_change = true where id = :'c';
select pg_temp.expect(not pg_temp.flag(:'c'), 'clients cannot flag themselves');
select pg_temp.as_user(:'d');
select pg_temp.expect_error($q$update public.profiles set nickname = 'minsu' where id = current_setting('request.jwt.claim.sub')::uuid$q$, 'nickname_taken');
update public.profiles set nickname = 'DoraTheNew' where id = :'d';
select pg_temp.expect(not pg_temp.flag(:'d') and (select nickname from public.profiles where id = :'d') = 'DoraTheNew', 'forced pick clears the flag');
select pg_temp.expect(public.nickname_cooldown_remaining() = 0, 'forced pick does not consume the allowance');
update public.profiles set nickname = 'DoraAgain' where id = :'d';
select pg_temp.expect((select nickname from public.profiles where id = :'d') = 'DoraAgain', 'first voluntary change after a forced pick is free');
select pg_temp.expect(public.nickname_cooldown_remaining() > 0, 'the voluntary change starts the cooldown');
reset role;
select pg_temp.expect((select count(*) from public.nickname_holds where user_id = :'d') = 1
    and exists (select 1 from public.nickname_holds where user_id = :'d' and nickname_key = 'dorathenew'),
    'only the voluntary change leaves a hold (the forced one does not)');

-- ---- exemptions ---------------------------------------------------------------
-- A SQL-editor / service-role edit (no JWT subject) skips the cooldown but not validation.
select set_config('request.jwt.claim.sub', '', true);
update public.profiles set nickname = 'OpsRenamed' where id = :'d';
select pg_temp.expect((select nickname from public.profiles where id = :'d') = 'OpsRenamed', 'operator edit skips the cooldown');
select pg_temp.expect_error($q$update public.profiles set nickname = 'ops renamed' where id = (select id from public.profiles limit 1)$q$, 'nickname_invalid');
-- super_admin skips the cooldown.
update public.profiles set role = 'super_admin' where id = :'d';
select pg_temp.as_user(:'d');
set local role authenticated;
update public.profiles set nickname = 'Overlord' where id = :'d';
select pg_temp.expect((select nickname from public.profiles where id = :'d') = 'Overlord', 'super_admin skips the cooldown');
reset role;

-- ---- storage-level guards ------------------------------------------------------
select pg_temp.expect(exists (select 1 from pg_indexes where indexname = 'profiles_nickname_key_uidx'
                                and indexdef like 'CREATE UNIQUE INDEX%'), 'unique index on nickname_key');
alter table public.profiles disable trigger bind_profile_nickname;
select pg_temp.expect_error(format($q$update public.profiles set nickname = 'MINSU' where id = %L$q$, :'b'), 'duplicate key value');
select pg_temp.expect_error(format($q$update public.profiles set nickname = 'a b' where id = %L$q$, :'b'), 'new row for relation "profiles" violates check constraint "nickname_chars"');
select pg_temp.expect_error(format($q$update public.profiles set nickname = U&'\FF2D\FF4F' where id = %L$q$, :'b'), 'new row for relation "profiles" violates check constraint "nickname_chars"');
alter table public.profiles enable trigger bind_profile_nickname;
-- Legacy rows that mix scripts (grandfathered) still accept unrelated edits.
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000ff');
alter table public.profiles disable trigger bind_profile_nickname;
insert into public.profiles(id, nickname, profile_complete) values ('00000000-0000-0000-0000-0000000000ff', U&'\BBFC\C218abc', true);
alter table public.profiles enable trigger bind_profile_nickname;
update public.profiles set bio = 'legacy ok', last_seen_at = now() where id = '00000000-0000-0000-0000-0000000000ff';
select pg_temp.expect(bio = 'legacy ok', 'grandfathered mixed-script name accepts other edits')
    from public.profiles where id = '00000000-0000-0000-0000-0000000000ff';
select pg_temp.expect(not has_table_privilege('authenticated', 'public.nickname_holds', 'select')
                  and not has_function_privilege('authenticated', 'public.nickname_problem(text,uuid)', 'execute'),
                      'holds and the internal validator are not client-readable');
rollback;
