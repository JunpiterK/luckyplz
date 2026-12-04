-- Unique, multilingual nicknames (2026-12-05). Apply in the Supabase SQL Editor as the
-- project's postgres role, after 2026-12-04-player-battle-tags.sql. Safe to re-run.
--
-- Rules (operator decisions):
--   * One nickname per account, globally unique. The BattleTag stays the permanent
--     account id; the nickname is the visible name.
--   * Uniqueness key = lower(NFKC(nickname)), kept in the generated column
--     profiles.nickname_key behind a unique index. "Minsu" = "minsu" = full-width.
--   * 2-20 characters (after NFKC) of ONE script family plus digits, "_" and "-".
--     Families: Latin (with diacritics), Cyrillic, Arabic, Devanagari, Thai, Hangul,
--     Han+Hiragana+Katakana (one family). No spaces, emoji, control, invisible or
--     bidi characters; combining marks only directly after a letter of their script.
--   * Reserved names stay blocked (reserved_nicknames), compared on the same key AND on a
--     small confusable "skeleton" (Cyrillic look-alikes folded to Latin, Latin diacritics
--     stripped), so Cyrillic "api"-lookalikes of a reserved name are refused. This is not
--     a full Unicode confusables table.
--   * At most 3 combining marks may follow a letter (Thai/Devanagari/Arabic need up to 3).
--   * A change is free the first time, then once per 30 days (super_admin and
--     service-role/SQL-editor edits are exempt). The released name is held 30 days:
--     nobody else can take it, the previous owner can take it back. "First setup" (no
--     cooldown, no history) means: the profile was never complete AND the account has no
--     nickname history. A client cannot flip profile_complete back to false to re-enter it
--     (2026-12-05-profile-privileged-columns.sql pins that column for client roles).
--   * Existing duplicates: the earliest created account keeps the name; every later
--     one gets a temporary unique name and profiles.nickname_needs_change = true. The
--     forced re-pick does not consume the 30-day allowance and is not held.
--   * Operator-forced renames (ops_apply_sanction 'rename') set the same flag. The flag is
--     only writable by definer functions that announce it with the transaction-local setting
--     lp.mod_rename_flag, by SQL-editor/service edits (no JWT subject) and by super_admins.
--
-- Requires a database whose ctype can case-fold non-ASCII (the guard below checks it). Pre-check:
--   select lower(U&'\00C9\0414\0419') = U&'\00E9\0434\0439';   -- must return true
-- On false this file aborts and applies nothing.
--
-- Client-visible error messages raised by the profiles trigger and finish_player_setup:
--   nickname_invalid (23514)  nickname_mixed_script (23514)  nickname_reserved (P0001)
--   nickname_taken (23505)    nickname_held (23505)
--   nickname_cooldown:<seconds> (P0001, DETAIL = next allowed time, UTC ISO-8601)
--
-- The sections between the "schema-block" markers are mirrored into schema.sql.
begin;

-- Fail fast: the uniqueness key uses lower(). On a database whose ctype is "C"/"POSIX" lower()
-- only folds ASCII, so "ÉDITH"/"édith" (or Cyrillic "ИВАН"/"иван") would be two distinct names.
do $guard$
begin
    if lower(U&'\00C9\0414\0419') is distinct from U&'\00E9\0434\0439' then
        raise exception 'unique-nicknames aborted, nothing applied: this database ctype (%) cannot case-fold non-ASCII text with lower(), so nickname uniqueness would be wrong for accented Latin and Cyrillic names. Use a UTF-8 database with a real ctype (Supabase default en_US.UTF-8 / C.UTF-8).',
            (select datctype from pg_database where datname = current_database())
            using errcode = '0A000';
    end if;
end
$guard$;

-- >>> schema-block:foundation
-- Character classes live in ONE place. Regex classes use explicit ranges because
-- \p{Script} is not available in PostgreSQL regular expressions.
create or replace function public.nickname_char_class(kind text)
returns text language sql immutable parallel safe set search_path = '' as $$
    select case kind
        when 'neutral'      then '0-9_\-'
        when 'latin'        then 'A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF'
        when 'cyrillic'     then '\u0400-\u0481\u048A-\u052F'
        when 'arabic'       then '\u0621-\u063F\u0641-\u064A\u066E\u066F\u0671-\u06D3\u06D5\u06FA-\u06FF\u0750-\u077F\u0660-\u0669\u06F0-\u06F9'
        when 'arabic_m'     then '\u064B-\u065F\u0670'
        when 'devanagari'   then '\u0904-\u0939\u093D\u0950\u0958-\u0961\u0971-\u097F\u0966-\u096F'
        when 'devanagari_m' then '\u0900-\u0903\u093A-\u093C\u093E-\u094D\u0951-\u0957\u0962\u0963'
        when 'thai'         then '\u0E01-\u0E30\u0E32\u0E33\u0E40-\u0E46\u0E50-\u0E59'
        when 'thai_m'       then '\u0E31\u0E34-\u0E3A\u0E47-\u0E4E'
        when 'hangul'       then '\uAC00-\uD7A3'
        when 'han_kana'     then '\u3041-\u3096\u309D\u309E\u30A1-\u30FA\u30FC-\u30FE\u3005\u3007\u3400-\u4DBF\u4E00-\u9FFF\U00020000-\U0002A6DF'
        else ''
    end;
$$;

-- Script families that may not be mixed inside one nickname. Allowing Latin next to
-- Hangul or Han (e.g. "minsu민수") would be a one-line change here and in LP_NICK_FAMILIES
-- in public/js/supabase-config.js.
create or replace function public.nickname_script_state(n text)
returns text language plpgsql immutable parallel safe set search_path = '' as $$
declare
    fams constant text[] := array['latin','cyrillic','arabic','devanagari','thai','hangul','han_kana'];
    neutral constant text := public.nickname_char_class('neutral');
    f text; l text; m text; all_l text := ''; all_m text := '';
begin
    foreach f in array fams loop
        all_l := all_l || public.nickname_char_class(f);
        all_m := all_m || public.nickname_char_class(f || '_m');
    end loop;
    -- Every character is allowed somewhere; marks only follow a letter, at most 3 in a row.
    if n !~ ('^(?:[' || neutral || ']|[' || all_l || '][' || all_m || ']{0,3})+$') then
        return 'invalid';
    end if;
    foreach f in array fams loop
        l := public.nickname_char_class(f);
        m := public.nickname_char_class(f || '_m');
        if m = '' then
            if n ~ ('^[' || neutral || l || ']+$') then return 'ok'; end if;
        elsif n ~ ('^(?:[' || neutral || ']|[' || l || '][' || m || ']{0,3})+$') then
            return 'ok';
        end if;
    end loop;
    return 'mixed_script';
end;
$$;
revoke all on function public.nickname_script_state(text) from public, anon, authenticated, service_role;

-- Uniqueness key. IMMUTABLE so it can back a generated column; callable by table writers.
create or replace function public.nickname_norm_key(p text)
returns text language sql immutable strict parallel safe set search_path = '' as $$
    select lower(normalize(p, nfkc));
$$;
-- Confusable skeleton, used ONLY to compare against reserved names. Cyrillic letters that
-- are visually identical to a Latin one fold to it; Latin diacritics are stripped (NFD).
-- Deliberately small: digits and rarer scripts are not folded.
create or replace function public.nickname_confusable_key(p text)
returns text language sql immutable strict parallel safe set search_path = '' as $$
    select translate(
        regexp_replace(normalize(lower(normalize(p, nfkc)), nfd), '[\u0300-\u036F]', '', 'g'),
        U&'\0430\0435\043E\0440\0441\0443\0445\0456\0458\0455\0501\04BB\043A\043C\043D\0442\0475\051B\051D\04CF',
        'aeopcyxijsdhkmhtvqwl');
$$;
-- Character-set guard used by the table CHECK (does not judge script mixing, so legacy
-- rows that mixed Hangul and Latin keep passing every unrelated UPDATE).
create or replace function public.nickname_shape_ok(p text)
returns boolean language sql immutable parallel safe set search_path = '' as $$
    select p ~ ('^[' || public.nickname_char_class('neutral')
        || public.nickname_char_class('latin') || public.nickname_char_class('cyrillic')
        || public.nickname_char_class('arabic') || public.nickname_char_class('arabic_m')
        || public.nickname_char_class('devanagari') || public.nickname_char_class('devanagari_m')
        || public.nickname_char_class('thai') || public.nickname_char_class('thai_m')
        || public.nickname_char_class('hangul') || public.nickname_char_class('han_kana') || ']+$');
$$;
grant execute on function public.nickname_char_class(text), public.nickname_norm_key(text),
    public.nickname_shape_ok(text), public.nickname_confusable_key(text) to public, anon, authenticated;

-- Released names are held for 30 days; the previous owner may take theirs back.
create table if not exists public.nickname_holds (
    nickname_key text primary key,
    user_id      uuid not null references auth.users(id) on delete cascade,
    held_until   timestamptz not null
);
create index if not exists nickname_holds_until_idx on public.nickname_holds (held_until);
alter table public.nickname_holds enable row level security;
revoke all on public.nickname_holds from public, anon, authenticated, service_role;

-- History (also created by 2026-04-30-nickname-cooldown.sql). "forced" rows come from
-- a duplicate re-pick and never count toward the 30-day allowance.
create table if not exists public.nickname_changes (
    id            bigserial   primary key,
    user_id       uuid        not null references auth.users(id) on delete cascade,
    old_nickname  text        not null,
    new_nickname  text        not null,
    changed_at    timestamptz not null default now()
);
alter table public.nickname_changes add column if not exists forced boolean not null default false;
create index if not exists nickname_changes_user_idx on public.nickname_changes (user_id, changed_at desc);
alter table public.nickname_changes enable row level security;
alter table public.profiles add column if not exists nickname_needs_change boolean not null default false;
alter table public.profiles add column if not exists nickname_key text
    generated always as (public.nickname_norm_key(nickname)) stored;
-- >>> end-schema-block:foundation

-- >>> schema-block:history-policies
-- (schema.sql places these after profiles.role exists)
alter table public.nickname_changes enable row level security;
drop policy if exists "nickname_changes_select_own" on public.nickname_changes;
create policy "nickname_changes_select_own" on public.nickname_changes for select using (auth.uid() = user_id);
drop policy if exists "nickname_changes_select_admin" on public.nickname_changes;
create policy "nickname_changes_select_admin" on public.nickname_changes for select using (
    exists (select 1 from public.profiles where id = auth.uid() and role in ('admin','super_admin')));
drop policy if exists "nickname_changes_no_direct_insert" on public.nickname_changes;
create policy "nickname_changes_no_direct_insert" on public.nickname_changes for insert with check (false);
-- >>> end-schema-block:history-policies

-- Existing duplicates: the EARLIEST created account keeps the name. The old per-change
-- trigger would log these renames as voluntary changes, so it goes first; its
-- replacement is installed below after the data is clean.
drop trigger if exists profile_nickname_cooldown on public.profiles;
drop trigger if exists bind_profile_nickname on public.profiles;
do $$
declare
    r record; tmp text; num text; attempt int; renamed int := 0;
begin
    for r in
        select d.id, d.nickname, d.battle_tag from (
            select p.id, p.nickname, p.battle_tag,
                   row_number() over (partition by p.nickname_key
                       order by coalesce(u.created_at, p.created_at), p.created_at, p.id) as rn
            from public.profiles p left join auth.users u on u.id = p.id
        ) d where d.rn > 1 order by d.id
    loop
        num := split_part(r.battle_tag, '#', 2);
        tmp := 'Player' || right(num, 14);
        attempt := 0;
        while exists (select 1 from public.profiles where nickname_key = public.nickname_norm_key(tmp))
              or exists (select 1 from public.reserved_nicknames where nickname_lower = public.nickname_norm_key(tmp)) loop
            attempt := attempt + 1;
            tmp := left('Player' || right(num, 12), 17) || '_' || attempt::text;
        end loop;
        update public.profiles set nickname = tmp, nickname_needs_change = true where id = r.id;
        insert into public.nickname_changes (user_id, old_nickname, new_nickname, forced)
            values (r.id, r.nickname, tmp, true);
        renamed := renamed + 1;
    end loop;
    raise notice 'unique-nicknames: renamed % duplicate account(s) to a temporary name (nickname_needs_change = true)', renamed;
end $$;

-- >>> schema-block:rules
-- Lets other scripts and the legacy check keep their name; the CHECK now follows the
-- shared character classes instead of the old Latin+Hangul whitelist.
alter table public.profiles drop constraint if exists nickname_chars;
alter table public.profiles add constraint nickname_chars check (public.nickname_shape_ok(nickname));
create unique index if not exists profiles_nickname_key_uidx on public.profiles (nickname_key);

-- Returns NULL when the nickname may be used by p_me, otherwise the reason:
-- invalid | mixed_script | reserved | taken | held. Internal; clients use
-- check_nickname_available or the profiles trigger.
create or replace function public.nickname_problem(p_raw text, p_me uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
    n text; k text; sk text; state text; hold_owner uuid; hold_until timestamptz;
begin
    if p_raw is null or char_length(p_raw) > 64 then return 'invalid'; end if;
    n := normalize(p_raw, nfkc);
    if char_length(n) < 2 or char_length(n) > 20 then return 'invalid'; end if;
    state := public.nickname_script_state(n);
    if state <> 'ok' then return state; end if;
    if n !~ '[^_\-]' then return 'invalid'; end if;
    k := public.nickname_norm_key(n);
    sk := public.nickname_confusable_key(n);
    if exists (select 1 from public.reserved_nicknames r
                where r.nickname_lower = k or public.nickname_confusable_key(r.nickname_lower) = sk) then
        return 'reserved';
    end if;
    if exists (select 1 from public.profiles where nickname_key = k and id is distinct from p_me) then return 'taken'; end if;
    select h.user_id, h.held_until into hold_owner, hold_until from public.nickname_holds h where h.nickname_key = k;
    if found and hold_until > now() and hold_owner is distinct from p_me then return 'held'; end if;
    return null;
end;
$$;
revoke all on function public.nickname_problem(text, uuid) from public, anon, authenticated, service_role;

create or replace function public.raise_nickname_problem(problem text)
returns void language plpgsql set search_path = '' as $$
begin
    if problem = 'taken' then
        raise exception using errcode = '23505', message = 'nickname_taken';
    elsif problem = 'held' then
        raise exception using errcode = '23505', message = 'nickname_held';
    elsif problem = 'reserved' then
        raise exception using errcode = 'P0001', message = 'nickname_reserved';
    elsif problem = 'mixed_script' then
        raise exception using errcode = '23514', message = 'nickname_mixed_script';
    else
        raise exception using errcode = '23514', message = 'nickname_invalid';
    end if;
end;
$$;
revoke all on function public.raise_nickname_problem(text) from public, anon, authenticated, service_role;

-- Server-side authority for every write path (direct upsert from /me/, the
-- finish_player_setup RPC, legacy clients). Runs before profiles_before_write.
create or replace function public.profiles_nickname_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    prev_nick text; prev_flag boolean; prev_complete boolean; existing boolean := false;
    n text; k text; prev_key text; problem text; forced boolean := false;
    last_change timestamptz; next_at timestamptz; is_super boolean := false;
    established boolean; mod_ok boolean;
begin
    n := normalize(new.nickname, nfkc);
    if tg_op = 'UPDATE' then
        prev_nick := old.nickname; prev_flag := old.nickname_needs_change; prev_complete := old.profile_complete;
        existing := true;
    else
        -- An upsert fires BEFORE INSERT even when it will update the existing row.
        select p.nickname, p.nickname_needs_change, p.profile_complete
          into prev_nick, prev_flag, prev_complete from public.profiles p where p.id = new.id;
        existing := found;
    end if;
    prev_flag := coalesce(prev_flag, false);

    if me is not null then
        select (role = 'super_admin') into is_super from public.profiles where id = me;
        is_super := coalesce(is_super, false);
    end if;

    -- The moderation RPC announces a flag change for exactly this transaction and account.
    mod_ok := coalesce(current_setting('lp.mod_rename_flag', true), '') = txid_current()::text || ':' || new.id::text;
    -- "Established" = past first setup: the profile was completed, or the account already has
    -- nickname history. A client cannot flip profile_complete to false to look new again.
    established := coalesce(prev_complete, false)
        or exists (select 1 from public.nickname_changes c where c.user_id = new.id);

    if existing and n is not distinct from prev_nick then
        -- Not a rename. The re-pick flag may only be flipped by the operator (no JWT subject),
        -- a super_admin, or the moderation RPC (mod_ok).
        if tg_op = 'UPDATE' and (me is null or is_super or mod_ok) then null;
        else new.nickname_needs_change := prev_flag; end if;
        new.nickname := n;
        return new;
    end if;

    problem := public.nickname_problem(n, new.id);
    if problem is not null then perform public.raise_nickname_problem(problem); end if;
    k := public.nickname_norm_key(n);

    if tg_op = 'UPDATE' then
        forced := prev_flag;
        -- A required re-pick must be a different name, not the same one in another case or width.
        if forced and k is not distinct from public.nickname_norm_key(old.nickname) then
            perform public.raise_nickname_problem('taken');
        end if;
        if established and not forced and me is not null and not is_super then
            select max(c.changed_at) into last_change from public.nickname_changes c
             where c.user_id = new.id and not c.forced;
            if last_change is not null and now() - last_change < interval '30 days' then
                next_at := last_change + interval '30 days';
                raise exception using errcode = 'P0001',
                    message = 'nickname_cooldown:' || ceil(extract(epoch from next_at - now()))::int,
                    detail = to_char(next_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
            end if;
        end if;
        if established then
            insert into public.nickname_changes (user_id, old_nickname, new_nickname, forced)
                values (new.id, old.nickname, n, forced);
            prev_key := public.nickname_norm_key(old.nickname);
            if not forced and prev_key is distinct from k then
                insert into public.nickname_holds (nickname_key, user_id, held_until)
                    values (prev_key, new.id, now() + interval '30 days')
                    on conflict (nickname_key) do update
                        set user_id = excluded.user_id, held_until = excluded.held_until;
            end if;
        end if;
        new.nickname_needs_change := false;
    elsif not existing then
        new.nickname_needs_change := false;
    else
        new.nickname_needs_change := prev_flag;
    end if;

    -- Taking a held name back (or one whose hold lapsed) ends the hold; stale holds go too.
    delete from public.nickname_holds h
     where (h.nickname_key = k and (h.user_id = new.id or h.held_until <= now()))
        or h.held_until < now() - interval '1 day';
    new.nickname := n;
    return new;
end;
$$;
revoke all on function public.profiles_nickname_rules() from public, anon, authenticated, service_role;
drop trigger if exists profile_nickname_cooldown on public.profiles;
drop trigger if exists bind_profile_nickname on public.profiles;
create trigger bind_profile_nickname before insert or update of nickname, nickname_needs_change on public.profiles
    for each row execute function public.profiles_nickname_rules();
drop function if exists public._profile_nickname_cooldown();

-- Seconds until the next voluntary change is allowed (0 = allowed now).
create or replace function public.nickname_cooldown_remaining()
returns int language plpgsql stable security definer set search_path = '' as $$
declare
    me uuid := auth.uid(); last_change timestamptz; flagged boolean;
begin
    if me is null then return 0; end if;
    select p.nickname_needs_change into flagged from public.profiles p where p.id = me;
    if coalesce(flagged, false) then return 0; end if;
    select max(c.changed_at) into last_change from public.nickname_changes c
     where c.user_id = me and not c.forced;
    if last_change is null then return 0; end if;
    return greatest(0, ceil(extract(epoch from last_change + interval '30 days' - now()))::int);
end;
$$;
revoke all on function public.nickname_cooldown_remaining() from public, anon;
grant execute on function public.nickname_cooldown_remaining() to authenticated;

create or replace function public.my_nickname_history(p_limit int default 20)
returns table (old_nickname text, new_nickname text, changed_at timestamptz)
language sql stable security definer set search_path = '' as $$
    select h.old_nickname, h.new_nickname, h.changed_at from public.nickname_changes h
     where h.user_id = (select auth.uid())
     order by h.changed_at desc limit greatest(1, least(p_limit, 100));
$$;
revoke all on function public.my_nickname_history(int) from public, anon;
grant execute on function public.my_nickname_history(int) to authenticated;
-- >>> end-schema-block:rules

-- >>> schema-block:rpc-check
-- Availability RPC for live typing feedback. reason: invalid | mixed_script | reserved |
-- taken | held. The caller's own current name counts as available.
create or replace function public.check_nickname_available(candidate text)
returns table(available boolean, reason text)
language plpgsql security definer
set search_path = ''
as $$
declare problem text;
begin
    problem := public.nickname_problem(candidate, auth.uid());
    return query select problem is null, problem;
end;
$$;
revoke all on function public.check_nickname_available(text) from public, anon, authenticated, service_role;
grant execute on function public.check_nickname_available(text) to authenticated, anon, service_role;
-- >>> end-schema-block:rpc-check

-- >>> schema-block:rpc-setup
-- First setup may personalize just the base. Lock the registry before the
-- profile in every signup path and commit both choices in the same transaction.
-- Nickname rules are enforced here and again by the profiles trigger.
create or replace function public.finish_player_setup(
    p_nickname text, p_email text, p_avatar_url text, p_bio text, p_tag_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    account public.account_battle_tags%rowtype;
    profile public.profiles%rowtype;
    base text;
    reserved_base text;
    problem text;
begin
    if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
    if p_nickname is not null and char_length(p_nickname) <= 64 then p_nickname := normalize(p_nickname, nfkc); end if;
    select * into strict account from public.account_battle_tags where user_id = me for update;
    select * into profile from public.profiles where id = me for update;
    base := split_part(account.battle_tag, '#', 1);
    if p_tag_name is not null and p_tag_name collate "C" <> base collate "C" then
        if account.setup_locked then raise exception 'battle_tag_locked'; end if;
        if p_tag_name collate "C" !~ '^[A-Za-z][A-Za-z0-9]{2,15}$' then
            raise exception 'battle_tag_invalid';
        end if;
        reserved_base := regexp_replace(lower(p_tag_name collate "C"), '[0-9]+$', '');
        if reserved_base in ('gamemaster','sysadmin','superadmin','luckyplzadmin','luckyplzstaff')
           or exists (select from public.reserved_nicknames
                      where nickname_lower in (lower(p_tag_name collate "C"), reserved_base)) then
            raise exception 'battle_tag_reserved';
        end if;
        base := p_tag_name;
    end if;
    if profile.profile_complete then
        if (p_nickname, p_email, p_avatar_url, p_bio) is distinct from
           (profile.nickname, profile.email, profile.avatar_url, profile.bio) then
            raise exception 'battle_tag_locked';
        end if;
    else
        problem := public.nickname_problem(p_nickname, me);
        if problem is not null then perform public.raise_nickname_problem(problem); end if;
        if not account.setup_locked then
            update public.account_battle_tags
               set battle_tag = base || '#' || split_part(account.battle_tag, '#', 2), setup_locked = true
             where user_id = me;
        end if;
        begin
            insert into public.profiles(id, nickname, email, avatar_url, bio, profile_complete)
                values (me, p_nickname, p_email, p_avatar_url, p_bio, true)
                on conflict (id) do update set nickname = excluded.nickname, email = excluded.email,
                    avatar_url = excluded.avatar_url, bio = excluded.bio, profile_complete = true
                returning * into profile;
        exception when unique_violation then
            -- Lost a race for the same name between the check and the write.
            raise exception using errcode = '23505', message = 'nickname_taken';
        end;
    end if;
    return to_jsonb(profile);
end;
$$;
revoke all on function public.finish_player_setup(text,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.finish_player_setup(text,text,text,text,text) to authenticated;
-- >>> end-schema-block:rpc-setup

-- >>> schema-block:rpc-find
-- A BattleTag (contains #) identifies one account; a nickname is unique, so it matches
-- on the same normalised key the unique index uses.
create or replace function public.find_public_players(identifier text)
returns table(id uuid, nickname text, battle_tag text, avatar_url text, bio text, profile_complete boolean, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
    select p.id, p.nickname, p.battle_tag, p.avatar_url, p.bio, p.profile_complete, p.created_at
    from public.profiles p
    where strpos(identifier, '#') > 0 and lower(p.battle_tag) = lower(btrim(identifier) collate "C")
    union all
    select p.id, p.nickname, p.battle_tag, p.avatar_url, p.bio, p.profile_complete, p.created_at
    from public.profiles p
    where strpos(identifier, '#') = 0 and p.nickname_key = public.nickname_norm_key(btrim(identifier))
    limit 2;
$$;
revoke all on function public.find_public_players(text) from public, anon, authenticated, service_role;
grant execute on function public.find_public_players(text) to anon, authenticated;
-- >>> end-schema-block:rpc-find

notify pgrst, 'reload schema';
commit;
