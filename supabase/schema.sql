-- Lucky Please — Supabase schema.
-- Run this in the Supabase SQL Editor. Idempotent (re-run safe).
-- Sections:
--   1. groups          — authenticated user's saved groups (auth.uid RLS)
--   2. bingo_winners   — realtime winner claims for multiplayer bingo
--                        (public reads/writes gated by room_code secret)

create table if not exists public.groups (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references auth.users(id) on delete cascade,
    name        text not null check (char_length(name) between 1 and 40),
    members     jsonb not null default '[]'::jsonb,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

create index if not exists groups_user_updated_idx
    on public.groups (user_id, updated_at desc);

alter table public.groups enable row level security;

drop policy if exists "groups_select_own" on public.groups;
drop policy if exists "groups_insert_own" on public.groups;
drop policy if exists "groups_update_own" on public.groups;
drop policy if exists "groups_delete_own" on public.groups;

create policy "groups_select_own"
    on public.groups for select
    using (auth.uid() = user_id);

create policy "groups_insert_own"
    on public.groups for insert
    with check (auth.uid() = user_id);

create policy "groups_update_own"
    on public.groups for update
    using (auth.uid() = user_id);

create policy "groups_delete_own"
    on public.groups for delete
    using (auth.uid() = user_id);

create or replace function public.groups_set_updated_at()
returns trigger as $$
begin
    new.updated_at = now();
    return new;
end;
$$ language plpgsql;

drop trigger if exists groups_set_updated_at on public.groups;
create trigger groups_set_updated_at
    before update on public.groups
    for each row execute function public.groups_set_updated_at();


-- ============================================================
-- 2. bingo_winners — realtime winner claims (max 100 concurrent)
-- ============================================================
-- Replaces the old broadcast-relay flow. Each player INSERTs a row
-- when they get bingo; host + every guest subscribes via
-- postgres_changes and rebuilds the winner list from DB state. DB
-- becomes the single source of truth — handles the claim storm
-- naturally (100 simultaneous inserts queue cleanly, unique index
-- prevents double-claim).
--
-- Auth model: rooms are code-gated, not user-gated. Anyone with the
-- code can read/write that room's rows. Field constraints prevent
-- obvious abuse (oversized nicknames, draws, lines). If abuse
-- becomes an issue later, tighten with an Edge Function that
-- re-validates.
create table if not exists public.bingo_winners (
    id          bigserial   primary key,
    room_code   text        not null,
    nickname    text        not null check (char_length(nickname) between 1 and 30),
    at_draw     int         not null check (at_draw between 0 and 500),
    lines       int         not null check (lines between 1 and 30),
    claimed_at  timestamptz not null default now()
);

-- One claim per (room, nickname). Second INSERT fails with 23505,
-- which the client silently ignores (covers "user clicks BINGO
-- twice" + "optimistic local + echoed insert" dedupe).
create unique index if not exists bingo_winners_one_per_player
    on public.bingo_winners (room_code, lower(nickname));

-- Query helper: fetch a room's winners in claim order.
create index if not exists bingo_winners_room_time
    on public.bingo_winners (room_code, claimed_at);

alter table public.bingo_winners enable row level security;

-- Open SELECT — realtime subscribers need this to receive INSERTs.
-- Scoped via the filter=room_code=eq.X client-side, not at RLS.
drop policy if exists "bingo_winners_select_all" on public.bingo_winners;
create policy "bingo_winners_select_all"
    on public.bingo_winners for select using (true);

-- Open INSERT with value validation. Room code is the shared secret
-- that separates rooms; anyone who has it can write to it, which
-- matches the broadcast-channel trust model we were already using.
drop policy if exists "bingo_winners_insert_all" on public.bingo_winners;
create policy "bingo_winners_insert_all"
    on public.bingo_winners for insert with check (
        char_length(room_code) between 3 and 12
        and char_length(nickname) between 1 and 30
        and at_draw between 0 and 500
        and lines between 1 and 30
    );

-- Realtime publication — required for postgres_changes subscriptions.
-- Wrapped in DO block because `add table` errors if already a member
-- (pg doesn't have IF NOT EXISTS for publication members).
do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'bingo_winners'
    ) then
        alter publication supabase_realtime add table public.bingo_winners;
    end if;
end$$;

-- Housekeeping recommendation: purge rows > 24h old periodically.
-- Not automated here — add via pg_cron when row count grows:
--   delete from public.bingo_winners where claimed_at < now() - interval '24 hours';


-- ============================================================
-- 3. profiles — authenticated user identity (nickname + avatar)
-- ============================================================
-- Why a separate table instead of auth.users.user_metadata?
--   user_metadata is client-mutable via updateUser() — anyone can
--   call it and set whatever. The database assigns a permanent BattleTag;
--   a player can separately choose the display nickname on their profile.
--
-- Key design choices:
--   • id = auth.uid (1:1 with auth.users)
--   • nickname: 2-20 chars of ONE script family (+ digits, _ and -),
--     globally unique on lower(NFKC(nickname)), reserved names blocked,
--     released names held 30 days (see the nickname rules block below)
--   • email stored separately from auth.users so users can opt to
--     expose a different contact address (also lets us add column-
--     level grants later without touching auth schema)
--   • profile_complete flag gates social features client-side;
--     defaults false until the signup-completion flow writes the
--     profile for the first time
--   • updated_at auto-maintained via trigger for cache invalidation

create table if not exists public.profiles (
    id               uuid        primary key references auth.users(id) on delete cascade,
    nickname         text        not null,
    email            text,
    avatar_url       text,
    bio              text        check (bio is null or char_length(bio) <= 160),
    profile_complete boolean     not null default false,
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now(),
    -- Character set (nickname_chars) is added below with the shared script classes.
    constraint nickname_length check (char_length(nickname) between 2 and 20)
);

-- BattleTags are allocated at account creation, including before nickname setup.
-- A non-cycling bigint sequence is shared by the initial backfill and future signups.
create sequence if not exists public.player_battle_tag_seq as bigint minvalue 100001 start with 100001 no cycle;
-- Suggestions are independent of accounts and never advance the number sequence.
create or replace function public.suggest_battle_tag_name()
returns text language plpgsql volatile set search_path = '' as $$
declare
    first_words constant text[] := array['Amber','Arctic','Ashen','Azure','Blazing','Brave','Bright','Bronze',
        'Copper','Coral','Cosmic','Crimson','Daring','Dawn','Dusk','Ember','Frost','Golden','Iron','Ivory',
        'Jade','Lunar','Misty','Neon','Nova','Onyx','Quiet','Rapid','Ruby','Silver','Solar','Storm','Swift','Wild',
        'Bouncy','Bubble','Cosy','Disco','Dreamy','Funky','Jolly','Mellow','Pixel','Pocket','Retro','Sonic',
        'Toasty','Velvet','Wavy','Zesty'];
    last_words constant text[] := array['Badger','Beacon','Comet','Crane','Dancer','Drake','Dragon','Eagle',
        'Falcon','Finch','Flame','Fox','Gecko','Glider','Hare','Hawk','Heron','Jaguar','Lynx','Mantis','Meteor',
        'Orca','Otter','Owl','Panda','Phoenix','Piper','Puma','Raven','Rider','Robin','Scout','Shark','Sparrow',
        'Stag','Tiger','Viper','Wolf','Wren','Banjo','Beat','Biscuit','Bolt','Button','Chord','Cookie','Drum',
        'Echo','Fiddle','Flipper','Jet','Lantern','Mochi','Pilot','Pinball','Rocket','Skater','Spark','Taco',
        'Tempo','Toaster','Waffle'];
begin
    return first_words[1 + floor(random() * cardinality(first_words))::int]
        || last_words[1 + floor(random() * cardinality(last_words))::int];
end;
$$;
revoke all on function public.suggest_battle_tag_name() from public, anon, authenticated, service_role;
grant execute on function public.suggest_battle_tag_name() to authenticated;
create or replace function public.generate_player_battle_tag()
returns text language sql volatile set search_path = '' as $$
    select public.suggest_battle_tag_name() || '#' || nextval('public.player_battle_tag_seq')::text;
$$;
revoke all on function public.generate_player_battle_tag() from public, anon, authenticated, service_role;

create table if not exists public.account_battle_tags (
    user_id uuid primary key references auth.users(id) on delete cascade,
    battle_tag text collate "C" not null,
    setup_locked boolean not null default false
);
-- Preserve tags from an earlier installation when widening the accepted names.
alter table public.account_battle_tags add column if not exists setup_locked boolean not null default false;
alter table public.account_battle_tags alter column battle_tag set default public.generate_player_battle_tag();
alter table public.account_battle_tags drop constraint if exists account_battle_tags_battle_tag_check;
do $$ begin
    if not exists (select from pg_constraint where conrelid = 'public.account_battle_tags'::regclass
                      and conname = 'account_battle_tag_format') then
        alter table public.account_battle_tags add constraint account_battle_tag_format
            check (battle_tag ~ '^[A-Za-z][A-Za-z0-9]{2,15}#[1-9][0-9]{5,18}$');
    end if;
end $$;
create unique index if not exists account_battle_tag_number_idx
    on public.account_battle_tags (split_part(battle_tag, '#', 2));
alter table public.account_battle_tags enable row level security;
revoke all on public.account_battle_tags from public, anon, authenticated, service_role;
revoke all on sequence public.player_battle_tag_seq from public, anon, authenticated, service_role;

create or replace function public.reject_battle_tag_reassignment()
returns trigger language plpgsql set search_path = '' as $$
begin
    if old.setup_locked or not new.setup_locked or old.user_id <> new.user_id
       or split_part(old.battle_tag,'#',2) <> split_part(new.battle_tag,'#',2) then
        raise exception using errcode = '23514', message = 'battle_tag_immutable';
    end if;
    return new;
end;
$$;
revoke all on function public.reject_battle_tag_reassignment() from public, anon, authenticated, service_role;
drop trigger if exists protect_battle_tag on public.account_battle_tags;
create trigger protect_battle_tag before update on public.account_battle_tags
    for each row when (old.* is distinct from new.*)
    execute function public.reject_battle_tag_reassignment();

create or replace function public.assign_signup_battle_tag()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    insert into public.account_battle_tags(user_id) values (new.id) on conflict (user_id) do nothing;
    return new;
end;
$$;
revoke all on function public.assign_signup_battle_tag() from public, anon, authenticated, service_role;
drop trigger if exists luckyplz_assign_battle_tag on auth.users;
create trigger luckyplz_assign_battle_tag after insert on auth.users
    for each row execute function public.assign_signup_battle_tag();

-- Adding a volatile default assigns each existing profile its own number without
-- changing updated_at or firing nickname, consent and moderation triggers.
alter table public.profiles add column if not exists battle_tag text collate "C" not null
    default public.generate_player_battle_tag();
alter table public.profiles alter column battle_tag drop default;
-- A tag attached to any public profile may already have been shared.
insert into public.account_battle_tags (user_id, battle_tag, setup_locked)
    select id, battle_tag, true from public.profiles
    on conflict (user_id) do update set setup_locked = true where not account_battle_tags.setup_locked;
insert into public.account_battle_tags (user_id)
    select u.id from auth.users u
    where not exists (select 1 from public.account_battle_tags t where t.user_id = u.id)
    on conflict (user_id) do nothing;
drop index if exists public.profiles_battle_tag_idx;
create unique index if not exists profiles_battle_tag_lookup_idx on public.profiles (lower(battle_tag));

create or replace function public.bind_profile_battle_tag()
returns trigger language plpgsql security definer set search_path = '' as $$
declare assigned text;
begin
    if tg_op = 'UPDATE' then
        if new.id is distinct from old.id or new.battle_tag is distinct from old.battle_tag then
            raise exception using errcode = '23514', message = 'battle_tag_immutable';
        end if;
        return new;
    end if;
    select t.battle_tag into assigned from public.account_battle_tags t where t.user_id = new.id for update;
    if not found then
        -- Another signup hook can insert the profile before the auth trigger runs.
        insert into public.account_battle_tags(user_id) values (new.id)
            on conflict (user_id) do nothing;
        select t.battle_tag into strict assigned from public.account_battle_tags t where t.user_id = new.id;
    end if;
    if new.battle_tag is not null and new.battle_tag <> assigned then
        raise exception using errcode = '23514', message = 'battle_tag_immutable';
    end if;
    -- Legacy clients can still create their profile by upsert. Publishing the
    -- profile finalizes the tag even if that profile row is deleted later.
    update public.account_battle_tags set setup_locked = true where user_id = new.id and not setup_locked;
    new.battle_tag := assigned;
    return new;
end;
$$;
revoke all on function public.bind_profile_battle_tag() from public, anon, authenticated, service_role;
drop trigger if exists bind_profile_battle_tag on public.profiles;
create trigger bind_profile_battle_tag before insert or update of id, battle_tag on public.profiles
    for each row execute function public.bind_profile_battle_tag();

create or replace function public.get_my_battle_tag()
returns text language sql stable security definer set search_path = '' as $$
    select t.battle_tag from public.account_battle_tags t where t.user_id = (select auth.uid());
$$;
revoke all on function public.get_my_battle_tag() from public, anon, authenticated, service_role;
grant execute on function public.get_my_battle_tag() to authenticated;

drop index if exists public.profiles_nickname_lower_idx;
create index if not exists profiles_display_nickname_idx on public.profiles (lower(nickname));

create index if not exists profiles_updated_idx
    on public.profiles (updated_at desc);

alter table public.profiles enable row level security;

-- READ: everyone can select. Client code is responsible for only
-- including email in queries where the row is the user's own. If
-- the product later requires true column-level isolation for email,
-- replace this with a view + split policy.
drop policy if exists "profiles_select_public" on public.profiles;
drop policy if exists "profiles_insert_own"    on public.profiles;
drop policy if exists "profiles_update_own"    on public.profiles;

create policy "profiles_select_public"
    on public.profiles for select using (true);

-- WRITE: strictly own row only. Supabase RLS pins auth.uid() from
-- the JWT, so there's no way a guest token can forge another user's
-- id (the FK on id → auth.users would fail regardless).
create policy "profiles_insert_own"
    on public.profiles for insert
    with check (auth.uid() = id);

create policy "profiles_update_own"
    on public.profiles for update
    using (auth.uid() = id) with check (auth.uid() = id);
-- Privileged columns (role, ban fields, nickname_needs_change, created_at) are pinned for client roles by
-- aa_profile_privileged_guard, installed with the moderation section at the end of this file.

-- Reserved nicknames — names users shouldn't be able to claim so
-- nobody can impersonate staff/system/etc. Extend over time.
create table if not exists public.reserved_nicknames (
    nickname_lower text primary key
);

insert into public.reserved_nicknames (nickname_lower) values
    ('admin'),('administrator'),('moderator'),('mod'),('system'),
    ('host'),('luckyplz'),('lucky'),('support'),('help'),
    ('official'),('bot'),('null'),('undefined'),('root'),
    ('guest'),('anonymous'),('anon'),('test'),('staff'),('api'),
    ('관리자'),('운영자'),('고객센터'),('운영팀'),('스태프'),('공지')
on conflict do nothing;
-- Only the operator maintains the reserved names used by both validators.
revoke insert, update, delete, truncate, references, trigger on public.reserved_nicknames from public, anon, authenticated;

-- ---- Unique multilingual nicknames (migrations/2026-12-05-unique-nicknames.sql) ----
-- Keep this block identical to that migration. An existing database with duplicate
-- names must run the migration first: it renames later duplicates before the unique
-- index below can be built.
do $guard$
begin
    if lower(U&'\00C9\0414\0419') is distinct from U&'\00E9\0434\0439' then
        raise exception 'unique-nicknames aborted, nothing applied: this database ctype (%) cannot case-fold non-ASCII text with lower(), so nickname uniqueness would be wrong for accented Latin and Cyrillic names. Use a UTF-8 database with a real ctype (Supabase default en_US.UTF-8 / C.UTF-8).',
            (select datctype from pg_database where datname = current_database())
            using errcode = '0A000';
    end if;
end
$guard$;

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

-- Guard trigger: enforce reserved-list check and keep updated_at
-- fresh on every write. Raising a custom exception gives the client
-- a machine-readable error code it can branch on.
create or replace function public.profiles_before_write()
returns trigger language plpgsql as $$
begin
    if exists (
        select 1 from public.reserved_nicknames
        where nickname_lower = lower(new.nickname)
    ) then
        raise exception using errcode = 'P0001',
            message = 'nickname_reserved';
    end if;
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists profiles_before_write on public.profiles;
create trigger profiles_before_write
    before insert or update on public.profiles
    for each row execute function public.profiles_before_write();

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


-- ============================================================
-- 4. friendships — bidirectional friend graph (request + accept)
-- ============================================================
-- Canonical row model: (user_a, user_b) where user_a < user_b.
-- Storing each friendship as exactly one row (ordered pair) avoids
-- the "two rows per friendship" duplication trap that plagues many
-- early-stage friend implementations. To tell requester apart from
-- addressee we carry `requester_id` separately.
--
-- Status lifecycle:
--   'pending'  → request sent, not yet accepted
--   'accepted' → mutual friendship
--   'blocked'  → one side blocked the other (still one row)
-- blocked_by tells us who blocked whom. On block, status flips to
-- blocked regardless of previous state and no DMs may be exchanged.

create table if not exists public.friendships (
    user_a        uuid        not null references auth.users(id) on delete cascade,
    user_b        uuid        not null references auth.users(id) on delete cascade,
    requester_id  uuid        not null references auth.users(id) on delete cascade,
    status        text        not null default 'pending'
                    check (status in ('pending','accepted','blocked')),
    blocked_by    uuid        references auth.users(id) on delete set null,
    created_at    timestamptz not null default now(),
    accepted_at   timestamptz,
    blocked_at    timestamptz,
    primary key (user_a, user_b),
    -- Enforce canonical ordering so the same two users can never
    -- produce two rows (a,b) and (b,a).
    constraint friends_ordered   check (user_a < user_b),
    constraint friends_not_self  check (user_a <> user_b),
    constraint requester_is_member check (requester_id in (user_a, user_b)),
    constraint blocked_by_member check (blocked_by is null or blocked_by in (user_a, user_b))
);

create index if not exists friendships_user_a_status_idx
    on public.friendships (user_a, status);
create index if not exists friendships_user_b_status_idx
    on public.friendships (user_b, status);

alter table public.friendships enable row level security;

drop policy if exists "friendships_select_own"  on public.friendships;
drop policy if exists "friendships_insert_own"  on public.friendships;
drop policy if exists "friendships_update_own"  on public.friendships;
drop policy if exists "friendships_delete_own"  on public.friendships;

-- SELECT: both participants can read their own friendships. Nobody
-- else can enumerate the graph.
create policy "friendships_select_own"
    on public.friendships for select
    using (auth.uid() in (user_a, user_b) and (status <> 'blocked' or blocked_by = auth.uid()));

-- INSERT: the requester (= auth.uid()) must be one of the two
-- members. Can't create a friendship on behalf of someone else.
-- Trigger (below) ensures the addressee has a profile row, which
-- doubles as a rate-limit hook later.
create policy "friendships_insert_own"
    on public.friendships for insert
    with check (
        auth.uid() in (user_a, user_b)
        and requester_id = auth.uid()
    );

-- UPDATE: either member can flip status (accept, block, unblock).
-- Payload validated by a trigger so only legal transitions run.
create policy "friendships_update_own"
    on public.friendships for update
    using (auth.uid() in (user_a, user_b));

-- DELETE: either member can unfriend. Deletes cascade into direct
-- messages via the application layer; we don't auto-delete DM
-- history on unfriend (users may want archival receipts).
create policy "friendships_delete_own"
    on public.friendships for delete
    using (auth.uid() in (user_a, user_b));

-- Rate limit: cap pending-outgoing requests to 20/hour per user.
-- Blocks obvious spam scripting without hurting normal flow.
create or replace function public.friendships_rate_limit()
returns trigger language plpgsql as $$
declare
    recent_count int;
begin
    if tg_op = 'INSERT' and new.status = 'pending' then
        select count(*) into recent_count from public.friendships
        where requester_id = new.requester_id
          and status = 'pending'
          and created_at > now() - interval '1 hour';
        if recent_count >= 20 then
            raise exception using errcode = 'P0002',
                message = 'friend_request_rate_limited';
        end if;
    end if;
    return new;
end;
$$;

drop trigger if exists friendships_rate_limit on public.friendships;
create trigger friendships_rate_limit
    before insert on public.friendships
    for each row execute function public.friendships_rate_limit();

-- The argument name is kept for existing clients. A BattleTag identifies one
-- account. A legacy nickname is accepted only when it matches one profile.
create or replace function public.send_friend_request(target_nickname text)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare
    me uuid := auth.uid();
    target_id uuid;
    matches uuid[];
    a uuid; b uuid;
    existing record;
begin
    if me is null then
        return jsonb_build_object('ok', false, 'error', 'not_authenticated');
    end if;
    if not public.is_active() then
        return jsonb_build_object('ok', false, 'error', 'blocked');
    end if;
    matches := array(select p.id from public.find_public_players(target_nickname) p);
    if cardinality(matches) > 1 then
        return jsonb_build_object('ok', false, 'error', 'ambiguous');
    end if;
    target_id := matches[1];
    if target_id is null then
        return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    if target_id = me then
        return jsonb_build_object('ok', false, 'error', 'cannot_friend_self');
    end if;
    if me < target_id then a := me; b := target_id;
    else a := target_id; b := me;
    end if;
    -- Concurrent requests for the same pair share the existing friendship.
    loop
        insert into public.friendships (user_a, user_b, requester_id, status)
            values (a, b, me, 'pending') on conflict (user_a, user_b) do nothing;
        if found then return jsonb_build_object('ok', true, 'status', 'pending'); end if;
        select * into existing from public.friendships where user_a = a and user_b = b for update;
        exit when found;
    end loop;
    if existing.status = 'accepted' then
        return jsonb_build_object('ok', false, 'error', 'already_friends');
    elsif existing.status = 'blocked' then
        if existing.blocked_by is not distinct from me then
            return jsonb_build_object('ok', false, 'error', 'blocked');
        end if;
        return jsonb_build_object('ok', false, 'error', 'not_found');
    elsif existing.requester_id = me then
        return jsonb_build_object('ok', false, 'error', 'already_requested');
    end if;
    update public.friendships set status = 'accepted', accepted_at = now()
        where user_a = a and user_b = b;
    return jsonb_build_object('ok', true, 'auto_accepted', true);
end;
$$;

revoke all on function public.send_friend_request(text) from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;

-- Realtime publication for friendships so the UI can react to new
-- requests live. Guarded so re-runs don't error.
do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'friendships'
    ) then
        alter publication supabase_realtime add table public.friendships;
    end if;
end$$;


-- ============================================================
-- 5. direct_messages — 1:1 messaging between accepted friends
-- ============================================================
-- Thread identity is the ordered pair (least, greatest) of the two
-- uuids — stored precomputed as `thread_id` so the (thread_id,
-- created_at) index serves both the thread-view query ("show me
-- thread X in order") and the inbox query ("my most-recent message
-- per counterparty"). Reduces two different access patterns to one
-- index scan.

create table if not exists public.direct_messages (
    id          bigserial    primary key,
    thread_id   uuid         not null,            -- = least(from,to) xor greatest — see trigger
    from_id     uuid         not null references auth.users(id) on delete cascade,
    to_id       uuid         not null references auth.users(id) on delete cascade,
    body        text         not null check (char_length(body) between 1 and 2000),
    created_at  timestamptz  not null default now(),
    read_at     timestamptz,
    deleted_at  timestamptz,
    constraint dm_not_self check (from_id <> to_id)
);

create index if not exists dm_thread_time_idx
    on public.direct_messages (thread_id, created_at desc);
create index if not exists dm_to_unread_idx
    on public.direct_messages (to_id, created_at desc)
    where read_at is null and deleted_at is null;

-- Compute thread_id from the uuid pair. Using a deterministic hash
-- of least||greatest so both participants arrive at the same id
-- without having to write "least(...,...)||greatest(...,...)" in
-- every query. Stored so Realtime filters (=eq) can use it.
create or replace function public.dm_compute_thread_id()
returns trigger language plpgsql as $$
declare
    a uuid; b uuid;
begin
    if new.from_id < new.to_id then a := new.from_id; b := new.to_id;
    else a := new.to_id; b := new.from_id;
    end if;
    -- uuid_generate_v5 isn't available by default — use md5() over
    -- the pair and cast to uuid. Deterministic, collision-resistant.
    new.thread_id := md5(a::text || '_' || b::text)::uuid;
    return new;
end;
$$;

drop trigger if exists dm_compute_thread_id on public.direct_messages;
create trigger dm_compute_thread_id
    before insert on public.direct_messages
    for each row execute function public.dm_compute_thread_id();

-- Must be friends to DM. Applied server-side so a client that
-- forgets to check locally still can't send messages to strangers.
create or replace function public.dm_require_friendship()
returns trigger language plpgsql as $$
declare
    a uuid; b uuid;
    fs record;
begin
    if new.from_id < new.to_id then a := new.from_id; b := new.to_id;
    else a := new.to_id; b := new.from_id;
    end if;
    select * into fs from public.friendships
        where user_a = a and user_b = b;
    if not found then
        raise exception using errcode = 'P0003', message = 'not_friends';
    end if;
    if fs.status = 'blocked' then
        raise exception using errcode = 'P0004', message = 'blocked';
    end if;
    if fs.status <> 'accepted' then
        raise exception using errcode = 'P0005', message = 'not_accepted';
    end if;
    return new;
end;
$$;

drop trigger if exists dm_require_friendship on public.direct_messages;
create trigger dm_require_friendship
    before insert on public.direct_messages
    for each row execute function public.dm_require_friendship();

alter table public.direct_messages enable row level security;

drop policy if exists "dm_select_own"   on public.direct_messages;
drop policy if exists "dm_insert_from"  on public.direct_messages;
drop policy if exists "dm_update_read"  on public.direct_messages;
drop policy if exists "dm_delete_own"   on public.direct_messages;

-- SELECT: only participants. Realtime subscribers use this policy
-- to decide delivery too — the receiver gets INSERT events for
-- their own to_id rows, nobody else's.
create policy "dm_select_own"
    on public.direct_messages for select
    using (auth.uid() in (from_id, to_id));

-- INSERT: sender is auth.uid() and the friendship trigger gates
-- the rest. No way to spoof from_id without owning that session.
create policy "dm_insert_from"
    on public.direct_messages for insert
    with check (from_id = auth.uid());

-- UPDATE: only the receiver can mark a message read.
create policy "dm_update_read"
    on public.direct_messages for update
    using (to_id = auth.uid())
    with check (to_id = auth.uid());

-- DELETE: only the sender, and only via the soft-delete pattern
-- (set deleted_at) — but we don't enforce that at RLS because
-- DELETE means hard removal. Application uses UPDATE deleted_at
-- instead; hard DELETE is reserved for cleanup jobs.
create policy "dm_delete_own"
    on public.direct_messages for delete
    using (from_id = auth.uid());

do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'direct_messages'
    ) then
        alter publication supabase_realtime add table public.direct_messages;
    end if;
end$$;

-- Inbox query — one row per counterparty with most-recent message
-- + unread count. Returned as a composite so the client gets
-- everything it needs to render the conversation list in one call.
create or replace function public.dm_inbox()
returns table (
    thread_id       uuid,
    friend_id       uuid,
    friend_nickname text,
    friend_avatar   text,
    friend_authed   boolean,
    last_body       text,
    last_created_at timestamptz,
    last_from_me    boolean,
    unread_count    bigint
) language sql security definer
set search_path = public
as $$
    with me as (select auth.uid() as uid),
    latest as (
        select distinct on (thread_id)
            thread_id,
            case when from_id = (select uid from me) then to_id else from_id end as friend_id,
            body, created_at,
            from_id = (select uid from me) as last_from_me
        from public.direct_messages
        where deleted_at is null
          and (from_id = (select uid from me) or to_id = (select uid from me))
        order by thread_id, created_at desc
    ),
    unread as (
        select thread_id, count(*) as c
        from public.direct_messages
        where to_id = (select uid from me) and read_at is null and deleted_at is null
        group by thread_id
    )
    select l.thread_id,
           l.friend_id,
           p.nickname       as friend_nickname,
           p.avatar_url     as friend_avatar,
           p.profile_complete as friend_authed,
           l.body           as last_body,
           l.created_at     as last_created_at,
           l.last_from_me,
           coalesce(u.c, 0) as unread_count
    from latest l
    join public.profiles p on p.id = l.friend_id
    left join unread u on u.thread_id = l.thread_id
    where not exists (
        select 1 from public.friendships f
        where f.user_a = least(l.friend_id, (select uid from me))
          and f.user_b = greatest(l.friend_id, (select uid from me))
          and f.status = 'blocked')
    order by l.created_at desc;
$$;

grant execute on function public.dm_inbox() to authenticated;


-- ============================================================
-- 6. chat_rooms, chat_members, chat_messages — group chat
-- ============================================================
-- Separate tables from direct_messages because the access model
-- is fundamentally different (N-to-N room membership vs 1-to-1
-- friendship-gated). Keeping them apart means each query hits a
-- tighter schema + index, and the RLS policies are easier to
-- reason about.
--
-- Design:
--   • chat_rooms owns the room + name + creator
--   • chat_members is the authoritative membership roster, with
--     per-user last_read_at for unread counts
--   • chat_messages stores the log
-- Membership cap enforced at application layer (RPC) rather than
-- via trigger — lets us return nice error codes instead of raising
-- a generic constraint violation.

create table if not exists public.chat_rooms (
    id              uuid        primary key default gen_random_uuid(),
    name            text        not null check (char_length(name) between 1 and 60),
    owner_id        uuid        not null references auth.users(id) on delete cascade,
    icon_emoji      text        check (icon_emoji is null or char_length(icon_emoji) <= 8),
    description     text        check (description is null or char_length(description) <= 200),
    created_at      timestamptz not null default now(),
    last_message_at timestamptz not null default now()
);

create index if not exists chat_rooms_last_msg_idx
    on public.chat_rooms (last_message_at desc);

create table if not exists public.chat_members (
    room_id        uuid        not null references public.chat_rooms(id) on delete cascade,
    user_id        uuid        not null references auth.users(id) on delete cascade,
    role           text        not null default 'member'
                     check (role in ('owner','admin','member')),
    joined_at      timestamptz not null default now(),
    last_read_at   timestamptz not null default now(),
    muted          boolean     not null default false,
    primary key (room_id, user_id)
);

-- Per-user "rooms I'm in" lookup — drives the chats list fetch.
create index if not exists chat_members_user_idx
    on public.chat_members (user_id);

create table if not exists public.chat_messages (
    id          bigserial    primary key,
    room_id     uuid         not null references public.chat_rooms(id) on delete cascade,
    from_id     uuid         not null references auth.users(id) on delete cascade,
    body        text         not null check (char_length(body) between 1 and 2000),
    created_at  timestamptz  not null default now(),
    edited_at   timestamptz,
    deleted_at  timestamptz
);

-- (room_id, created_at desc) serves both "show me the latest N
-- messages in room X" and "what's the newest message in room X".
create index if not exists chat_messages_room_time_idx
    on public.chat_messages (room_id, created_at desc);

-- Trigger: bumping last_message_at on the room whenever a new
-- message lands. Cheaper than computing MAX() in the list query.
create or replace function public.chat_messages_bump_room()
returns trigger language plpgsql security definer as $$
begin
    update public.chat_rooms
        set last_message_at = new.created_at
        where id = new.room_id;
    return new;
end;
$$;

drop trigger if exists chat_messages_bump_room on public.chat_messages;
create trigger chat_messages_bump_room
    after insert on public.chat_messages
    for each row execute function public.chat_messages_bump_room();

-- Helper: is auth.uid() a member of this room? Used in RLS and
-- RPCs so we don't duplicate the EXISTS logic everywhere.
create or replace function public.is_room_member(p_room uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
    select exists (
        select 1 from public.chat_members
        where room_id = p_room and user_id = auth.uid()
    );
$$;
grant execute on function public.is_room_member(uuid) to authenticated;

-- Helper: is auth.uid() the owner of this room?
create or replace function public.is_room_owner(p_room uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
    select exists (
        select 1 from public.chat_rooms
        where id = p_room and owner_id = auth.uid()
    );
$$;
grant execute on function public.is_room_owner(uuid) to authenticated;

alter table public.chat_rooms    enable row level security;
alter table public.chat_members  enable row level security;
alter table public.chat_messages enable row level security;

-- chat_rooms policies --------------------------------------------
drop policy if exists "chat_rooms_select_member"   on public.chat_rooms;
drop policy if exists "chat_rooms_insert_self"     on public.chat_rooms;
drop policy if exists "chat_rooms_update_owner"    on public.chat_rooms;
drop policy if exists "chat_rooms_delete_owner"    on public.chat_rooms;

-- SELECT: only members can see the room metadata. Non-members can't
-- even confirm that a given room id exists.
create policy "chat_rooms_select_member"
    on public.chat_rooms for select
    using (public.is_room_member(id));

-- INSERT: creator (= auth.uid()) must set themselves as owner. The
-- create_group_chat RPC handles adding them to chat_members in the
-- same transaction.
create policy "chat_rooms_insert_self"
    on public.chat_rooms for insert
    with check (owner_id = auth.uid());

create policy "chat_rooms_update_owner"
    on public.chat_rooms for update
    using (owner_id = auth.uid());

create policy "chat_rooms_delete_owner"
    on public.chat_rooms for delete
    using (owner_id = auth.uid());

-- chat_members policies ------------------------------------------
drop policy if exists "chat_members_select_peer"   on public.chat_members;
drop policy if exists "chat_members_insert_own"    on public.chat_members;
drop policy if exists "chat_members_update_self"   on public.chat_members;
drop policy if exists "chat_members_delete_self"   on public.chat_members;

-- SELECT: members of the room can see each other.
create policy "chat_members_select_peer"
    on public.chat_members for select
    using (public.is_room_member(room_id));

-- INSERT: direct INSERTs only permitted for self-join to a room
-- owned by auth.uid() (room creation path). Adding OTHERS is done
-- exclusively through invite_to_group_chat() RPC which runs as
-- SECURITY DEFINER.
create policy "chat_members_insert_own"
    on public.chat_members for insert
    with check (
        user_id = auth.uid()
        and exists (
            select 1 from public.chat_rooms
            where id = room_id and owner_id = auth.uid()
        )
    );

-- UPDATE: a member can update their own row (last_read_at, muted).
-- Role changes must go through the update_role RPC (future).
create policy "chat_members_update_self"
    on public.chat_members for update
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

-- DELETE: self-leave anytime, or owner can remove anyone (kick).
create policy "chat_members_delete_self"
    on public.chat_members for delete
    using (
        user_id = auth.uid()
        or public.is_room_owner(room_id)
    );

-- chat_messages policies -----------------------------------------
drop policy if exists "chat_msgs_select_member"   on public.chat_messages;
drop policy if exists "chat_msgs_insert_member"   on public.chat_messages;
drop policy if exists "chat_msgs_update_own"      on public.chat_messages;
drop policy if exists "chat_msgs_delete_own"      on public.chat_messages;

create policy "chat_msgs_select_member"
    on public.chat_messages for select
    using (public.is_room_member(room_id));

create policy "chat_msgs_insert_member"
    on public.chat_messages for insert
    with check (
        from_id = auth.uid()
        and public.is_room_member(room_id)
    );

create policy "chat_msgs_update_own"
    on public.chat_messages for update
    using (from_id = auth.uid());

create policy "chat_msgs_delete_own"
    on public.chat_messages for delete
    using (from_id = auth.uid() or public.is_room_owner(room_id));

-- Realtime publications so clients can subscribe to room messages
-- and member list changes.
do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname='supabase_realtime' and schemaname='public' and tablename='chat_messages'
    ) then alter publication supabase_realtime add table public.chat_messages; end if;
    if not exists (
        select 1 from pg_publication_tables
        where pubname='supabase_realtime' and schemaname='public' and tablename='chat_members'
    ) then alter publication supabase_realtime add table public.chat_members; end if;
    if not exists (
        select 1 from pg_publication_tables
        where pubname='supabase_realtime' and schemaname='public' and tablename='chat_rooms'
    ) then alter publication supabase_realtime add table public.chat_rooms; end if;
end$$;

-- ---- RPCs ------------------------------------------------------
-- Create a group with an initial member list. Must be friends with
-- every invitee (matches the 1:1 DM rule — you can't pull strangers
-- into a chat). Caps initial membership at 50.
create or replace function public.create_group_chat(
    p_name        text,
    p_member_ids  uuid[],
    p_icon_emoji  text default '💬'
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    me       uuid := auth.uid();
    new_room_id uuid;
    uid      uuid;
    a uuid; b uuid;
begin
    if me is null then
        return jsonb_build_object('ok', false, 'error', 'not_authenticated');
    end if;
    if p_name is null or char_length(trim(p_name)) < 1 then
        return jsonb_build_object('ok', false, 'error', 'invalid_name');
    end if;
    if array_length(p_member_ids, 1) is null then
        p_member_ids := array[]::uuid[];
    end if;
    if array_length(p_member_ids, 1) > 50 then
        return jsonb_build_object('ok', false, 'error', 'too_many_members');
    end if;

    -- Friendship gate: every invitee must be an accepted friend.
    foreach uid in array p_member_ids loop
        if uid = me then continue; end if;
        if me < uid then a := me; b := uid; else a := uid; b := me; end if;
        if not exists (
            select 1 from public.friendships
            where user_a = a and user_b = b and status = 'accepted'
        ) then
            return jsonb_build_object('ok', false, 'error', 'not_friends', 'offender', uid);
        end if;
    end loop;

    insert into public.chat_rooms (name, owner_id, icon_emoji)
        values (trim(p_name), me, coalesce(p_icon_emoji, '💬'))
        returning id into new_room_id;

    -- Owner row
    insert into public.chat_members (room_id, user_id, role) values (new_room_id, me, 'owner');

    -- Invitee rows (dedupe against self via DISTINCT + filter)
    insert into public.chat_members (room_id, user_id, role)
        select new_room_id, invitee.user_id, 'member'
        from unnest(p_member_ids) as invitee(user_id)
        where invitee.user_id <> me
        on conflict do nothing;

    return jsonb_build_object('ok', true, 'room_id', new_room_id);
end;
$$;
grant execute on function public.create_group_chat(text, uuid[], text) to authenticated;

-- Invite a single friend into an existing room. Must be room
-- member (enforced) + friends with target.
create or replace function public.invite_to_group_chat(
    p_room uuid, p_user uuid
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    me uuid := auth.uid();
    a uuid; b uuid;
    member_count int;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if not public.is_room_member(p_room) then
        return jsonb_build_object('ok', false, 'error', 'not_a_member');
    end if;
    if p_user = me then
        return jsonb_build_object('ok', false, 'error', 'cannot_invite_self');
    end if;
    if me < p_user then a := me; b := p_user; else a := p_user; b := me; end if;
    if not exists (
        select 1 from public.friendships
        where user_a = a and user_b = b and status = 'accepted'
    ) then
        return jsonb_build_object('ok', false, 'error', 'not_friends');
    end if;
    select count(*) into member_count from public.chat_members where room_id = p_room;
    if member_count >= 100 then
        return jsonb_build_object('ok', false, 'error', 'room_full');
    end if;
    insert into public.chat_members (room_id, user_id, role)
        values (p_room, p_user, 'member')
        on conflict do nothing;
    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.invite_to_group_chat(uuid, uuid) to authenticated;

-- Leave a room. Owner leaving transfers ownership to the oldest
-- remaining member (smallest joined_at). If they were the last
-- member, the room is deleted entirely.
create or replace function public.leave_group_chat(p_room uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    me uuid := auth.uid();
    was_owner boolean := false;
    successor uuid;
    remaining int;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if not public.is_room_member(p_room) then
        return jsonb_build_object('ok', false, 'error', 'not_a_member');
    end if;

    was_owner := public.is_room_owner(p_room);
    delete from public.chat_members where room_id = p_room and user_id = me;

    if was_owner then
        select count(*) into remaining from public.chat_members where room_id = p_room;
        if remaining = 0 then
            delete from public.chat_rooms where id = p_room;
            return jsonb_build_object('ok', true, 'room_deleted', true);
        end if;
        select user_id into successor from public.chat_members
            where room_id = p_room order by joined_at asc limit 1;
        update public.chat_rooms set owner_id = successor where id = p_room;
        update public.chat_members set role = 'owner'
            where room_id = p_room and user_id = successor;
    end if;
    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.leave_group_chat(uuid) to authenticated;

-- Chat-list RPC: all rooms the caller is in, plus unread counts
-- (messages since the caller's last_read_at) and the latest-message
-- preview. Single-shot render for the Chats tab.
create or replace function public.group_chat_list()
returns table (
    room_id         uuid,
    name            text,
    icon_emoji      text,
    owner_id        uuid,
    last_message_at timestamptz,
    last_body       text,
    last_from_id    uuid,
    last_from_nick  text,
    member_count    bigint,
    unread_count    bigint,
    my_role         text
) language sql security definer
set search_path = public
as $$
    with me as (select auth.uid() as uid),
    my_rooms as (
        select cm.room_id, cm.last_read_at, cm.role
        from public.chat_members cm
        where cm.user_id = (select uid from me)
    ),
    last_msg as (
        select distinct on (m.room_id) m.room_id, m.body, m.from_id, m.created_at
        from public.chat_messages m
        join my_rooms r on r.room_id = m.room_id
        where m.deleted_at is null
        order by m.room_id, m.created_at desc
    ),
    unread as (
        select m.room_id, count(*) as c
        from public.chat_messages m
        join my_rooms r on r.room_id = m.room_id
        where m.deleted_at is null
          and m.created_at > r.last_read_at
          and m.from_id <> (select uid from me)
        group by m.room_id
    ),
    member_counts as (
        select room_id, count(*) as c
        from public.chat_members
        where room_id in (select room_id from my_rooms)
        group by room_id
    )
    select cr.id,
           cr.name,
           cr.icon_emoji,
           cr.owner_id,
           cr.last_message_at,
           lm.body,
           lm.from_id,
           p.nickname,
           coalesce(mc.c, 0),
           coalesce(u.c, 0),
           r.role
    from my_rooms r
    join public.chat_rooms cr on cr.id = r.room_id
    left join last_msg lm on lm.room_id = cr.id
    left join public.profiles p on p.id = lm.from_id
    left join unread u on u.room_id = cr.id
    left join member_counts mc on mc.room_id = cr.id
    order by cr.last_message_at desc;
$$;
grant execute on function public.group_chat_list() to authenticated;

-- Room members RPC with profile data. Used for the member-list
-- modal + @mentions (future).
create or replace function public.group_chat_members(p_room uuid)
returns table (
    user_id          uuid,
    nickname         text,
    avatar_url       text,
    profile_complete boolean,
    role             text,
    joined_at        timestamptz
) language sql security definer
set search_path = public
as $$
    select cm.user_id,
           p.nickname,
           p.avatar_url,
           p.profile_complete,
           cm.role,
           cm.joined_at
    from public.chat_members cm
    join public.profiles p on p.id = cm.user_id
    where cm.room_id = p_room
      and public.is_room_member(p_room)  -- enforce: only members see the roster
    order by cm.joined_at asc;
$$;
grant execute on function public.group_chat_members(uuid) to authenticated;

-- Mark a room's messages read up to the caller's current time.
create or replace function public.mark_group_chat_read(p_room uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
    update public.chat_members
        set last_read_at = now()
        where room_id = p_room and user_id = auth.uid();
end;
$$;
grant execute on function public.mark_group_chat_read(uuid) to authenticated;


-- ============================================================
-- 7. Attachments — image (and later, file) upload columns on
--    both direct_messages and chat_messages
-- ============================================================
-- Two pieces:
--   (a) Schema additions below — additive, idempotent.
--   (b) Storage bucket — must be created in the Supabase dashboard
--       (see comment block at the bottom of this file). The public
--       bucket pattern is the standard messenger trade-off: file
--       paths are uuid-prefixed under each user's folder, so URLs
--       aren't enumerable, and we get cheap CDN-served downloads
--       without per-fetch signed-URL minting.
--
-- Constraints chosen for both safety and predictability:
--   • 10 MB cap matches what Slack / Telegram allow for attachments
--     before they switch to a different upload path
--   • mime check rejects garbage early at INSERT time so a hostile
--     client can't write a row with type='<script>...'
--   • body becomes nullable so attachment-only messages work; the
--     paired body_or_attach CHECK keeps the row meaningful

alter table public.direct_messages
    add column if not exists attachment_url   text,
    add column if not exists attachment_type  text,
    add column if not exists attachment_size  bigint,
    add column if not exists attachment_name  text;

alter table public.direct_messages
    drop constraint if exists dm_attach_type_format;
alter table public.direct_messages
    add  constraint dm_attach_type_format
    check (attachment_type is null
           or attachment_type ~ '^[a-z]+/[a-z0-9.\-+]+$');
alter table public.direct_messages
    drop constraint if exists dm_attach_size_bound;
alter table public.direct_messages
    add  constraint dm_attach_size_bound
    check (attachment_size is null
           or (attachment_size between 0 and 10485760));
alter table public.direct_messages
    drop constraint if exists dm_attach_name_len;
alter table public.direct_messages
    add  constraint dm_attach_name_len
    check (attachment_name is null
           or char_length(attachment_name) <= 200);

-- Body may now be null IF an attachment is present. The original
-- length CHECK (1-2000) treats null as passing, so no rewrite needed.
alter table public.direct_messages
    alter column body drop not null;
alter table public.direct_messages
    drop constraint if exists dm_body_or_attach;
alter table public.direct_messages
    add  constraint dm_body_or_attach
    check (body is not null or attachment_url is not null);

alter table public.chat_messages
    add column if not exists attachment_url   text,
    add column if not exists attachment_type  text,
    add column if not exists attachment_size  bigint,
    add column if not exists attachment_name  text;

alter table public.chat_messages
    drop constraint if exists chat_attach_type_format;
alter table public.chat_messages
    add  constraint chat_attach_type_format
    check (attachment_type is null
           or attachment_type ~ '^[a-z]+/[a-z0-9.\-+]+$');
alter table public.chat_messages
    drop constraint if exists chat_attach_size_bound;
alter table public.chat_messages
    add  constraint chat_attach_size_bound
    check (attachment_size is null
           or (attachment_size between 0 and 10485760));
alter table public.chat_messages
    drop constraint if exists chat_attach_name_len;
alter table public.chat_messages
    add  constraint chat_attach_name_len
    check (attachment_name is null
           or char_length(attachment_name) <= 200);

alter table public.chat_messages
    alter column body drop not null;
alter table public.chat_messages
    drop constraint if exists chat_body_or_attach;
alter table public.chat_messages
    add  constraint chat_body_or_attach
    check (body is not null or attachment_url is not null);

-- ── STORAGE BUCKET SETUP (one-time, dashboard) ─────────────────
-- After running this SQL, in the Supabase dashboard:
--   1. Storage → New Bucket → name: 'chat-attachments'
--      Public: YES (so img URLs render without signed-URL minting)
--      File size limit: 10 MB
--      Allowed MIME types: image/png, image/jpeg, image/jpg,
--                          image/gif, image/webp, image/heic
--   2. Storage → Policies → chat-attachments → New Policy
--      Use the SQL editor with these (or click "Insert Template"):
--
--   (Do NOT create a bucket-wide SELECT policy such as "chat_attach_read_public" — it lets anyone LIST every chat
--    image. The scoped read policy "chat_attach_read_scoped" comes from 2026-12-06-security-hardening.sql §9b; the
--    public bucket serves existing image URLs without any SELECT policy. Plan to go private: docs/SECURITY.md.)
--
--   create policy "chat_attach_write_own_folder"
--     on storage.objects for insert
--     with check (
--       bucket_id = 'chat-attachments'
--       and auth.role() = 'authenticated'
--       and (storage.foldername(name))[1] = auth.uid()::text
--     );
--
--   create policy "chat_attach_update_own_folder"
--     on storage.objects for update
--     using (
--       bucket_id = 'chat-attachments'
--       and (storage.foldername(name))[1] = auth.uid()::text
--     );
--
--   create policy "chat_attach_delete_own_folder"
--     on storage.objects for delete
--     using (
--       bucket_id = 'chat-attachments'
--       and (storage.foldername(name))[1] = auth.uid()::text
--     );
--
-- The "own folder" gate means uploads are forced to start with
-- `<user_id>/<anything>`, which (a) makes per-user cleanup a
-- cascade-style delete by prefix, and (b) prevents one user from
-- overwriting another's file. While the bucket is public any holder of
-- the exact URL can fetch a file (the URL is the secret; names are
-- uuid-prefixed so they are not guessable) — listing is limited by the
-- scoped policy above.


-- ============================================================
-- 8. message_reactions — emoji reactions on DM + group messages
-- ============================================================
-- Single table with a `kind` discriminator (dm | group) pointing at
-- direct_messages.id or chat_messages.id. Two tables would give
-- cleaner RLS but force the client to branch twice for every
-- operation; one table + a SECURITY DEFINER can_see_message()
-- helper keeps the client path uniform.
--
-- thread_key is auto-populated by trigger (= direct_messages.thread_id
-- for DMs, chat_messages.room_id for groups). Lets Realtime
-- subscriptions filter by a single "I'm in thread X" key across both
-- kinds.
--
-- UNIQUE (kind, message_id, user_id, emoji) allows one row per
-- (user, message, emoji) — second-press-to-remove semantics are
-- implemented by the toggle_reaction RPC (DELETE-then-INSERT).

create table if not exists public.message_reactions (
    id           bigserial    primary key,
    kind         text         not null check (kind in ('dm','group')),
    message_id   bigint       not null,
    thread_key   uuid,
    user_id      uuid         not null references auth.users(id) on delete cascade,
    emoji        text         not null check (char_length(emoji) between 1 and 16),
    created_at   timestamptz  not null default now(),
    unique (kind, message_id, user_id, emoji)
);

create index if not exists message_reactions_message_idx
    on public.message_reactions (kind, message_id);
create index if not exists message_reactions_thread_idx
    on public.message_reactions (thread_key);

-- Compute thread_key by joining the parent message table at insert
-- time. Keeps Realtime filter simple + cheap.
create or replace function public.set_reaction_thread_key()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
    if new.kind = 'dm' then
        select thread_id into new.thread_key
        from public.direct_messages where id = new.message_id;
    else
        select room_id into new.thread_key
        from public.chat_messages where id = new.message_id;
    end if;
    if new.thread_key is null then
        raise exception using errcode = 'P0006', message = 'message_not_found';
    end if;
    return new;
end;
$$;

drop trigger if exists set_reaction_thread_key on public.message_reactions;
create trigger set_reaction_thread_key
    before insert on public.message_reactions
    for each row execute function public.set_reaction_thread_key();

-- Access helper: the caller sees this reaction iff they can see the
-- underlying message. Runs as SECURITY DEFINER so we can read both
-- message tables without the caller needing direct SELECT access.
create or replace function public.can_see_message(p_kind text, p_msg_id bigint)
returns boolean language sql stable security definer
set search_path = public
as $$
    select case
        when p_kind = 'dm' then
            exists (
                select 1 from public.direct_messages
                where id = p_msg_id
                  and auth.uid() in (from_id, to_id)
            )
        when p_kind = 'group' then
            exists (
                select 1 from public.chat_messages m
                where m.id = p_msg_id
                  and public.is_room_member(m.room_id)
            )
        else false
    end;
$$;
grant execute on function public.can_see_message(text, bigint) to authenticated;

alter table public.message_reactions enable row level security;

drop policy if exists "reactions_select_access" on public.message_reactions;
drop policy if exists "reactions_insert_own"    on public.message_reactions;
drop policy if exists "reactions_delete_own"    on public.message_reactions;

create policy "reactions_select_access"
    on public.message_reactions for select
    using (public.can_see_message(kind, message_id));

create policy "reactions_insert_own"
    on public.message_reactions for insert
    with check (
        user_id = auth.uid()
        and public.can_see_message(kind, message_id)
    );

create policy "reactions_delete_own"
    on public.message_reactions for delete
    using (user_id = auth.uid());

-- Add to the Realtime publication so subscribers see live INSERT/DELETE.
do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname='supabase_realtime' and schemaname='public' and tablename='message_reactions'
    ) then
        alter publication supabase_realtime add table public.message_reactions;
    end if;
end$$;

-- Toggle RPC: single-roundtrip add-or-remove based on whether the
-- row already exists. Returns {ok, action:'added'|'removed'} so the
-- client can update its local chip state without waiting for the
-- Realtime echo.
create or replace function public.toggle_reaction(
    p_kind text, p_msg_id bigint, p_emoji text
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
    me uuid := auth.uid();
    deleted int;
    safe_emoji text := left(p_emoji, 16);
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if p_kind not in ('dm','group') then return jsonb_build_object('ok', false, 'error', 'bad_kind'); end if;
    if not public.can_see_message(p_kind, p_msg_id) then
        return jsonb_build_object('ok', false, 'error', 'no_access');
    end if;
    delete from public.message_reactions
        where kind = p_kind and message_id = p_msg_id
          and user_id = me and emoji = safe_emoji;
    get diagnostics deleted = row_count;
    if deleted > 0 then
        return jsonb_build_object('ok', true, 'action', 'removed', 'emoji', safe_emoji);
    end if;
    insert into public.message_reactions (kind, message_id, user_id, emoji)
        values (p_kind, p_msg_id, me, safe_emoji);
    return jsonb_build_object('ok', true, 'action', 'added', 'emoji', safe_emoji);
end;
$$;
grant execute on function public.toggle_reaction(text, bigint, text) to authenticated;


-- ============================================================
-- 8. Presence + Game Invites (added 2026-04-21)
-- See supabase/migrations/2026-04-21-presence-and-invites.sql
-- ============================================================
-- =====================================================================
-- Migration: Presence + Game Invites
-- Date:      2026-04-21
-- Purpose:   Adds live online-status for friends + a real-time game
--            invite flow. Designed to be idempotent — running it twice
--            must not fail and must not duplicate rows.
--
-- Rationale:
--   Presence: Kakao/Line-style online indicator. Manual override
--   ('online' / 'dnd' / 'offline') is stored in profiles so it
--   survives tab close. Actual live connectivity is derived client-
--   side from Supabase Realtime Presence channel join/leave events;
--   this row just stores the user's *intent*. The "appear offline"
--   mode (manual_status = 'offline') wins over live connectivity
--   even if the user is on the page.
--
--   Invites: a host that just opened a game can fire a game_invite
--   row at a friend. The target's open tab (on any page) subscribes
--   to its own `lp_inbox_<uid>` realtime channel and sees the INSERT.
--   A toast pops with Accept / Decline. 60s TTL — if they don't act
--   in time, the host can re-invite.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Presence — profiles.manual_status
-- ---------------------------------------------------------------------
alter table public.profiles
    add column if not exists manual_status text
        default 'online'
        check (manual_status in ('online','dnd','offline'));

-- last_seen_at is set to now() whenever any authenticated action runs
-- via the heartbeat RPC. Useful as a fallback indicator for friends
-- who were recently active but whose browser is now suspended.
alter table public.profiles
    add column if not exists last_seen_at timestamptz default now();

-- Lightweight heartbeat. Client pings this every ~45 seconds from any
-- logged-in tab so we have a server-side "last active" signal. SQL
-- language function = cheapest possible RPC (no plpgsql context).
-- Appearing offline must not keep refreshing last_seen_at (profiles are world-readable).
create or replace function public.presence_heartbeat()
returns void
language sql security definer
set search_path = public
as $$
    update public.profiles
       set last_seen_at = now()
     where id = auth.uid() and coalesce(manual_status,'online') <> 'offline';
$$;
grant execute on function public.presence_heartbeat() to authenticated;

-- Convenience setter — keeps logic (validation, RLS bypass via
-- security definer) out of the client. The CHECK on the column
-- catches garbage values but this is a cleaner surface to call.
create or replace function public.set_manual_status(p_status text)
returns text
language plpgsql security definer
set search_path = public
as $$
begin
    if p_status not in ('online','dnd','offline') then
        raise exception 'bad_status';
    end if;
    update public.profiles
       set manual_status = p_status,
           last_seen_at  = now()
     where id = auth.uid();
    return p_status;
end;
$$;

grant execute on function public.set_manual_status(text) to authenticated;


-- ---------------------------------------------------------------------
-- 2. Game invites — transient rows with a 60-second TTL
-- ---------------------------------------------------------------------
-- Each INSERT fires Realtime, which is how the target tab learns about
-- the invite even if it's on a completely different page of the site.
-- Status transitions: 'pending' → 'accepted' | 'declined' | 'expired'
-- | 'cancelled'. Terminal states are never re-opened; the host
-- re-invites by creating a new row.
create table if not exists public.game_invites (
    id          uuid primary key default gen_random_uuid(),
    from_id     uuid not null references auth.users(id) on delete cascade,
    to_id       uuid not null references auth.users(id) on delete cascade,
    game_type   text not null check (char_length(game_type) between 1 and 30),
    -- host game page / room URL (client just navigates to it)
    game_url    text not null check (char_length(game_url) between 1 and 300),
    status      text not null default 'pending'
                 check (status in ('pending','accepted','declined','expired','cancelled')),
    created_at  timestamptz not null default now(),
    responded_at timestamptz
);

-- Only pending invites are exclusive. Earlier installations also restricted
-- accepted, expired and cancelled history, blocking repeat invitations.
alter table public.game_invites drop constraint if exists game_invites_no_dup_pending;
create unique index if not exists game_invites_one_pending on public.game_invites(from_id,to_id) where status = 'pending';
-- Clients subscribe/read normally. Only the participant-scoped RPCs may write.
revoke insert, update, delete, truncate, references, trigger on public.game_invites from public, anon, authenticated;

create index if not exists game_invites_to_pending_idx
    on public.game_invites (to_id, created_at desc)
    where status = 'pending';

alter table public.game_invites enable row level security;

drop policy if exists "invites_select_self"   on public.game_invites;
drop policy if exists "invites_insert_from_friend" on public.game_invites;
drop policy if exists "invites_update_participant"  on public.game_invites;

-- Can see invites where you are sender or receiver.
create policy "invites_select_self"
    on public.game_invites for select
    using (auth.uid() = from_id or auth.uid() = to_id);

-- Only authenticated friends can invite each other, and only when the
-- target isn't in "offline" mode. DND is allowed — client filters DND
-- out of the modal, but the server lets a DND invite through so if the
-- user flips their status while the modal is open it still works.
create policy "invites_insert_from_friend"
    on public.game_invites for insert
    with check (
        auth.uid() = from_id
        and exists (
            select 1 from public.friendships f
            where ((f.user_a = from_id and f.user_b = to_id)
                or (f.user_a = to_id and f.user_b = from_id))
              and f.status = 'accepted'
        )
        and exists (
            select 1 from public.profiles p
            where p.id = to_id
              and coalesce(p.manual_status, 'online') <> 'offline'
        )
    );

-- Target can accept/decline; sender can cancel. Either way, only via
-- the respond/cancel RPCs below — the policy allows direct UPDATE but
-- the RPCs are the documented path.
create policy "invites_update_participant"
    on public.game_invites for update
    using (auth.uid() = from_id or auth.uid() = to_id);


create or replace function public.send_game_invite(p_to_id uuid, p_game_type text, p_game_url text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    destination text;
    pathname text;
    new_id uuid;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if me = p_to_id then raise exception 'self_invite'; end if;
    if not public.is_active() then raise exception 'blocked'; end if;
    if p_game_url is null or char_length(p_game_url) not between 1 and 300
       or p_game_url ~ '[[:space:][:cntrl:]]' or strpos(p_game_url, chr(92)) > 0
       or p_game_type is null or p_game_type collate "C" !~ '^[a-z0-9][a-z0-9-]{0,29}$' then
        raise exception 'invalid_game_url';
    end if;
    destination := regexp_replace(p_game_url, '^https://(www[.])?luckyplz[.]com/', '/');
    pathname := split_part(split_part(destination, '?', 1), '#', 1);
    if not (pathname collate "C" ~ '^/r/[2-9A-HJKMNP-TV-Z]{6}/?$'
        or (p_game_type = 'lobby' and pathname = '/lobby/')
        or pathname = '/games/' || p_game_type || '/') then
        raise exception 'invalid_game_url';
    end if;
    -- The friendship row also serializes concurrent sends from the same pair.
    perform 1 from public.friendships f where f.user_a = least(me,p_to_id)
        and f.user_b = greatest(me,p_to_id) and f.status = 'accepted' for update;
    if not found then raise exception 'not_friends'; end if;
    if not exists (select from public.profiles p where p.id = p_to_id
        and p.banned_at is null and coalesce(p.manual_status,'online') <> 'offline') then
        raise exception 'recipient_offline';
    end if;
    update public.game_invites set status='cancelled', responded_at=now()
        where from_id = me and to_id = p_to_id and status='pending';
    insert into public.game_invites(from_id,to_id,game_type,game_url)
        values(me,p_to_id,p_game_type,destination) returning id into new_id;
    return new_id;
end;
$$;
revoke all on function public.send_game_invite(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.send_game_invite(uuid,text,text) to authenticated;

create or replace function public.respond_game_invite(p_invite_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    inv public.game_invites%rowtype;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if p_action is null or p_action not in ('accept','decline') then raise exception 'bad_action'; end if;
    select * into inv from public.game_invites where id = p_invite_id and to_id = me for update;
    if not found then raise exception 'not_found'; end if;
    if inv.status <> 'pending' then raise exception 'already_%', inv.status; end if;
    if inv.created_at < now() - interval '2 minutes' then
        update public.game_invites set status='expired', responded_at=now() where id = inv.id;
        return jsonb_build_object('ok',false,'error','expired');
    end if;
    if p_action = 'accept' then
        if not public.is_active() or not exists (select from public.profiles p where p.id=inv.from_id and p.banned_at is null) then
            raise exception 'blocked';
        end if;
        if not exists (select from public.friendships f where f.user_a = least(me,inv.from_id)
            and f.user_b = greatest(me,inv.from_id) and f.status = 'accepted') then raise exception 'not_friends'; end if;
    end if;
    update public.game_invites set status = case p_action when 'accept' then 'accepted' else 'declined' end,
        responded_at = now() where id = inv.id;
    return jsonb_build_object('ok',true,'action',p_action,'game_url',inv.game_url,'from_id',inv.from_id,'game_type',inv.game_type);
end;
$$;
revoke all on function public.respond_game_invite(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.respond_game_invite(uuid,text) to authenticated;

-- RPC: host cancels an in-flight invite.
create or replace function public.cancel_game_invite(p_invite_id uuid)
returns boolean
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
    update public.game_invites
       set status = 'cancelled', responded_at = now()
     where id = p_invite_id
       and from_id = me
       and status = 'pending';
    return found;
end;
$$;
grant execute on function public.cancel_game_invite(uuid) to authenticated;


-- Realtime publication — so the target's tab sees INSERTs instantly.
do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname='supabase_realtime' and schemaname='public' and tablename='game_invites'
    ) then
        alter publication supabase_realtime add table public.game_invites;
    end if;
end$$;

-- ============================================================
-- 9. Admin RBAC + audit log (added 2026-04-21)
-- See supabase/migrations/2026-04-21-admin-rbac.sql
-- ============================================================
-- =====================================================================
-- Migration: Admin RBAC — roles, bans, audit log, management RPCs
-- Date:      2026-04-21
-- Purpose:   Give the operator a super-user role that can search, ban,
--            unban, delete, and promote other accounts — without
--            exposing the service_role key on the client. All mutations
--            go through security-definer RPCs that gate on is_admin()
--            and automatically append to admin_audit_log.
--
-- Role model:
--   user         — normal account (default for all signups)
--   admin        — can search + ban/unban/delete other USERS; cannot
--                  promote or demote anyone else
--   super_admin  — same as admin PLUS can promote/demote other roles.
--                  The operator's own account lives here.
--
-- Ban model:
--   Soft ban (banned_at NOT NULL): profile row preserved, writes
--   blocked via RLS, UI shows a banned banner. Reversible via unban.
--   Hard delete: auth.users row removed; FK ON DELETE CASCADE wipes
--   profiles, friendships, messages, etc. Irreversible.
--
-- Client gating is a convenience; server gating is the authority.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. profiles additions — role + ban fields
-- ---------------------------------------------------------------------
alter table public.profiles
    add column if not exists role text
        default 'user'
        check (role in ('user','admin','super_admin'));

alter table public.profiles
    add column if not exists banned_at  timestamptz;
alter table public.profiles
    add column if not exists banned_by  uuid references auth.users(id) on delete set null;
alter table public.profiles
    add column if not exists ban_reason text check (ban_reason is null or char_length(ban_reason) <= 500);

create index if not exists profiles_role_idx on public.profiles (role) where role <> 'user';
create index if not exists profiles_banned_idx on public.profiles (banned_at) where banned_at is not null;

-- nickname_changes policies need profiles.role (table: see the nickname block in section 3).
-- (schema.sql places these after profiles.role exists)
alter table public.nickname_changes enable row level security;
drop policy if exists "nickname_changes_select_own" on public.nickname_changes;
create policy "nickname_changes_select_own" on public.nickname_changes for select using (auth.uid() = user_id);
drop policy if exists "nickname_changes_select_admin" on public.nickname_changes;
create policy "nickname_changes_select_admin" on public.nickname_changes for select using (
    exists (select 1 from public.profiles where id = auth.uid() and role in ('admin','super_admin')));
drop policy if exists "nickname_changes_no_direct_insert" on public.nickname_changes;
create policy "nickname_changes_no_direct_insert" on public.nickname_changes for insert with check (false);


-- ---------------------------------------------------------------------
-- 2. Helper predicates — the single source of truth for role checks.
--    Every admin RPC calls one of these in its first line; duplicating
--    the query inline would be both slower and easier to mis-write.
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
    select coalesce(
        (select role in ('admin','super_admin') from public.profiles where id = auth.uid()),
        false
    );
$$;
grant execute on function public.is_admin() to authenticated;

create or replace function public.is_super_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
    select coalesce(
        (select role = 'super_admin' from public.profiles where id = auth.uid()),
        false
    );
$$;
grant execute on function public.is_super_admin() to authenticated;

-- Banned-user predicate — used by RLS WITH CHECK on write paths so a
-- banned user literally cannot INSERT into messages / friendships /
-- etc. Admins + super_admins are never considered banned even if some
-- stray state says they are; moderation tools must stay operational.
create or replace function public.is_active()
returns boolean
language sql stable security definer
set search_path = public
as $$
    select coalesce(
        (select banned_at is null from public.profiles where id = auth.uid()),
        true
    );
$$;
grant execute on function public.is_active() to authenticated;

-- A room member shares only the unguessable card ID in a signed Rooms v2
-- message. Receivers compare player_id with the verified signing device PID.
create table if not exists public.room_member_cards (
    card_id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    room_key text collate "C" not null check (room_key ~ '^[A-Za-z0-9_-]{22}$'),
    player_id text collate "C" not null check (player_id ~ '^p[a-z2-7]{20}$'),
    expires_at timestamptz not null,
    unique (user_id, room_key, player_id)
);
create index if not exists room_member_cards_expiry_idx on public.room_member_cards(expires_at);
alter table public.room_member_cards enable row level security;
revoke all on public.room_member_cards from public, anon, authenticated, service_role;

create or replace function public.issue_room_member_card(p_room text, p_player text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    card uuid;
    until_time timestamptz := now() + interval '2 hours';
begin
    if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
    if p_room is null or p_room collate "C" !~ '^[A-Za-z0-9_-]{22}$'
       or p_player is null or p_player collate "C" !~ '^p[a-z2-7]{20}$' then
        raise exception 'invalid_room_identity';
    end if;
    -- Serialize issuance and enforce the per-account cap even across devices.
    perform 1 from public.account_battle_tags where user_id = me for update;
    if not found or not exists (select from public.profiles p
        where p.id = me and p.profile_complete and p.banned_at is null) then
        raise exception 'profile_unavailable';
    end if;
    -- Expired cards immediately stop resolving. Subsequent issuance removes
    -- stale rows in indexed, bounded batches without waiting on other issuers.
    delete from public.room_member_cards c where c.card_id in (
        select old.card_id from public.room_member_cards old
        where old.expires_at <= now() order by old.expires_at limit 128 for update skip locked
    );
    update public.room_member_cards set expires_at = until_time
        where user_id = me and room_key = p_room and player_id = p_player and expires_at > now()
        returning card_id into card;
    if found then return card; end if;
    if (select count(*) from public.room_member_cards where user_id = me and expires_at > now()) >= 64 then
        raise exception 'room_card_limit';
    end if;
    insert into public.room_member_cards as c(user_id, room_key, player_id, expires_at)
        values (me, p_room, p_player, until_time)
        on conflict (user_id, room_key, player_id) do update
            set card_id = excluded.card_id, expires_at = excluded.expires_at
        returning c.card_id into card;
    return card;
end;
$$;
revoke all on function public.issue_room_member_card(text,text) from public, anon, authenticated, service_role;
grant execute on function public.issue_room_member_card(text,text) to authenticated;

create or replace function public.resolve_room_member_cards(p_room text, p_cards uuid[])
returns table(card_id uuid, player_id text, user_id uuid, nickname text, battle_tag text)
language sql stable security definer set search_path = '' as $$
    select c.card_id, c.player_id, p.id, p.nickname, p.battle_tag
    from public.room_member_cards c join public.profiles p on p.id = c.user_id
    where auth.uid() is not null and public.is_active() and cardinality(p_cards) between 1 and 32
      and c.room_key = p_room and c.card_id = any(p_cards) and c.expires_at > now()
      and p.profile_complete and p.banned_at is null;
$$;
revoke all on function public.resolve_room_member_cards(text,uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.resolve_room_member_cards(text,uuid[]) to authenticated;


-- ---------------------------------------------------------------------
-- 3. Audit log — every admin mutation writes one row here. Preserved
--    even when a target is hard-deleted (no FK on target_id so the id
--    stays readable even after cascade deletion of the user).
-- ---------------------------------------------------------------------
create table if not exists public.admin_audit_log (
    id         bigserial   primary key,
    /* admin_id is nullable: when an admin or user self-deletes, the
       FK's ON DELETE SET NULL fires to preserve the audit row even
       after the actor is gone. metadata captures a snapshot of who
       it was (nickname/email/role) for post-hoc forensics. */
    admin_id   uuid        references auth.users(id) on delete set null,
    action     text        not null check (char_length(action) between 1 and 60),
    target_id  uuid,
    metadata   jsonb       default '{}'::jsonb,
    created_at timestamptz not null default now()
);
-- Retroactive fix for earlier migrations that set NOT NULL.
alter table public.admin_audit_log alter column admin_id drop not null;

create index if not exists admin_audit_admin_idx  on public.admin_audit_log (admin_id, created_at desc);
create index if not exists admin_audit_target_idx on public.admin_audit_log (target_id, created_at desc) where target_id is not null;
create index if not exists admin_audit_created_idx on public.admin_audit_log (created_at desc);

alter table public.admin_audit_log enable row level security;
drop policy if exists "audit_select_admin_only" on public.admin_audit_log;
create policy "audit_select_admin_only"
    on public.admin_audit_log for select
    using (public.is_admin());
-- No insert/update/delete policies — audit log is append-only via RPCs.
-- (security definer RPCs bypass RLS for inserts by design.)

-- Internal helper — every admin RPC calls this instead of inserting
-- into the audit log directly. Centralises the row shape.
create or replace function public._admin_log(
    p_action text, p_target uuid, p_metadata jsonb
) returns void
language sql security definer
set search_path = public
as $$
    insert into public.admin_audit_log (admin_id, action, target_id, metadata)
    values (auth.uid(), p_action, p_target, coalesce(p_metadata, '{}'::jsonb));
$$;


-- ---------------------------------------------------------------------
-- 4. Admin RPCs
-- ---------------------------------------------------------------------

-- List users, searchable by nickname OR email prefix. Results include
-- the email (non-admins only see their own email via profiles SELECT
-- RLS). Sorted: banned first, then most-recently-joined.
create or replace function public.admin_list_users(
    p_query text default '',
    p_limit int  default 50,
    p_offset int default 0
) returns table (
    id uuid,
    nickname text,
    email text,
    avatar_url text,
    role text,
    banned_at timestamptz,
    banned_by uuid,
    ban_reason text,
    profile_complete boolean,
    manual_status text,
    last_seen_at timestamptz,
    created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'not_admin'; end if;
    return query
        select p.id, p.nickname, p.email, p.avatar_url, p.role,
               p.banned_at, p.banned_by, p.ban_reason,
               p.profile_complete, p.manual_status, p.last_seen_at,
               p.created_at
        from public.profiles p
        where p_query = '' or
              p.nickname ilike (p_query || '%') or
              p.email    ilike (p_query || '%')
        order by (p.banned_at is not null) desc, p.created_at desc
        limit greatest(1, least(p_limit, 200))
        offset greatest(0, p_offset);
end;
$$;
grant execute on function public.admin_list_users(text, int, int) to authenticated;


-- Soft ban: mark the target as banned. RLS write policies on
-- user-generated tables consult is_active() so banned users are
-- immediately blocked from sending anything new.
create or replace function public.admin_ban_user(
    p_target uuid, p_reason text default null
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        target_role text;
begin
    if not public.is_admin() then raise exception 'not_admin'; end if;
    if p_target = me then raise exception 'cannot_target_self'; end if;

    select role into target_role from public.profiles where id = p_target;
    if not found then raise exception 'target_not_found'; end if;
    /* Regular admins can't ban other admins/super_admins — prevents a
       rogue admin from locking out the super_admin. Only super_admin
       can ban another admin (and they still can't ban themselves via
       the guard above). */
    if target_role in ('admin','super_admin') and not public.is_super_admin() then
        raise exception 'target_is_admin';
    end if;

    update public.profiles
       set banned_at = now(),
           banned_by = me,
           ban_reason = left(coalesce(p_reason, ''), 500)
     where id = p_target;

    perform public._admin_log('ban_user', p_target, jsonb_build_object('reason', p_reason));
    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.admin_ban_user(uuid, text) to authenticated;


create or replace function public.admin_unban_user(p_target uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'not_admin'; end if;
    update public.profiles
       set banned_at = null, banned_by = null, ban_reason = null
     where id = p_target;
    if not found then raise exception 'target_not_found'; end if;
    perform public._admin_log('unban_user', p_target, '{}'::jsonb);
    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.admin_unban_user(uuid) to authenticated;


-- Hard delete: removes the auth.users row which cascades to profiles,
-- friendships, messages, chat members, reactions, invites, etc. (every
-- table that FKs to auth.users or profiles with ON DELETE CASCADE).
-- Irreversible — the audit log keeps the record of the action + the
-- old user's id + nickname so we have a paper trail.
create or replace function public.admin_delete_user(p_target uuid)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        snapshot jsonb;
        target_role text;
begin
    if not public.is_admin() then raise exception 'not_admin'; end if;
    if p_target = me then raise exception 'cannot_target_self'; end if;

    select role into target_role from public.profiles where id = p_target;
    if target_role in ('admin','super_admin') and not public.is_super_admin() then
        raise exception 'target_is_admin';
    end if;

    /* Snapshot before deletion so the audit log captures who it was. */
    select jsonb_build_object(
        'nickname', nickname,
        'email', email,
        'role', role,
        'banned_at', banned_at,
        'created_at', created_at
    ) into snapshot from public.profiles where id = p_target;

    /* Deleting from auth.users cascades everywhere. */
    delete from auth.users where id = p_target;

    perform public._admin_log('delete_user', p_target, snapshot);
    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.admin_delete_user(uuid) to authenticated;


-- super_admin only — change another user's role. Useful for promoting
-- a trusted moderator to admin, or demoting. Cannot change own role.
create or replace function public.admin_set_role(
    p_target uuid, p_new_role text
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        old_role text;
begin
    if not public.is_super_admin() then raise exception 'not_super_admin'; end if;
    if p_target = me then raise exception 'cannot_target_self'; end if;
    if p_new_role not in ('user','admin','super_admin') then raise exception 'bad_role'; end if;

    select role into old_role from public.profiles where id = p_target;
    if not found then raise exception 'target_not_found'; end if;

    update public.profiles set role = p_new_role where id = p_target;
    perform public._admin_log('set_role', p_target,
        jsonb_build_object('from', old_role, 'to', p_new_role));
    return jsonb_build_object('ok', true, 'role', p_new_role);
end;
$$;
grant execute on function public.admin_set_role(uuid, text) to authenticated;


-- Recent audit log entries, newest first. Admins can see all.
create or replace function public.admin_get_audit_log(
    p_limit int default 100,
    p_offset int default 0
) returns table (
    id bigint,
    admin_id uuid,
    admin_nickname text,
    action text,
    target_id uuid,
    target_nickname text,
    metadata jsonb,
    created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'not_admin'; end if;
    return query
        select l.id, l.admin_id,
               pa.nickname as admin_nickname,
               l.action, l.target_id,
               pt.nickname as target_nickname,
               l.metadata, l.created_at
        from public.admin_audit_log l
        left join public.profiles pa on pa.id = l.admin_id
        left join public.profiles pt on pt.id = l.target_id
        order by l.created_at desc
        limit greatest(1, least(p_limit, 500))
        offset greatest(0, p_offset);
end;
$$;
grant execute on function public.admin_get_audit_log(int, int) to authenticated;


-- ---------------------------------------------------------------------
-- 5. Ban enforcement — add is_active() gate to every write-path RLS
--    policy on user-generated tables. Banned users keep READ access
--    (so they can see the banned banner + their history) but cannot
--    create new rows anywhere.
-- ---------------------------------------------------------------------

-- direct_messages: block banned senders
drop policy if exists "direct_messages_insert_if_friends" on public.direct_messages;
create policy "direct_messages_insert_if_friends"
    on public.direct_messages for insert
    with check (
        auth.uid() = from_id
        and public.is_active()
        and exists (
            select 1 from public.friendships f
            where ((f.user_a = from_id and f.user_b = to_id)
                or (f.user_a = to_id and f.user_b = from_id))
              and f.status = 'accepted'
        )
    );

-- chat_messages: block banned senders from posting in group chats
do $$
declare pol_name text;
begin
    /* The policy name changed across iterations; drop anything that
       looks like an insert policy on chat_messages and recreate. */
    for pol_name in
        select policyname from pg_policies
        where schemaname='public' and tablename='chat_messages' and cmd='INSERT'
    loop
        execute format('drop policy %I on public.chat_messages', pol_name);
    end loop;
end$$;
create policy "chat_messages_insert_member_active"
    on public.chat_messages for insert
    with check (
        auth.uid() = from_id
        and public.is_active()
        and public.is_room_member(room_id)
    );

-- friendships: block banned users from sending new friend requests
do $$
declare pol_name text;
begin
    for pol_name in
        select policyname from pg_policies
        where schemaname='public' and tablename='friendships' and cmd='INSERT'
    loop
        execute format('drop policy %I on public.friendships', pol_name);
    end loop;
end$$;
create policy "friendships_insert_active"
    on public.friendships for insert
    with check (
        (auth.uid() = user_a or auth.uid() = user_b)
        and public.is_active()
    );

-- game_invites: block banned users from inviting
drop policy if exists "invites_insert_from_friend" on public.game_invites;
create policy "invites_insert_from_friend"
    on public.game_invites for insert
    with check (
        auth.uid() = from_id
        and public.is_active()
        and exists (
            select 1 from public.friendships f
            where ((f.user_a = from_id and f.user_b = to_id)
                or (f.user_a = to_id and f.user_b = from_id))
              and f.status = 'accepted'
        )
        and exists (
            select 1 from public.profiles p
            where p.id = to_id
              and coalesce(p.manual_status, 'online') <> 'offline'
        )
    );

-- message_reactions: block banned users from reacting
drop policy if exists "reactions_insert_own" on public.message_reactions;
create policy "reactions_insert_own"
    on public.message_reactions for insert
    with check (
        user_id = auth.uid()
        and public.is_active()
        and public.can_see_message(kind, message_id)
    );

-- ============================================================
-- 10. Self-account deletion (added 2026-04-22)
-- See supabase/migrations/2026-04-22-self-delete.sql
-- ============================================================
-- =====================================================================
-- Migration: Self-account deletion
-- Date:      2026-04-22
-- Purpose:   Let a regular user delete their own account from the /me/
--            profile editor. Cascades through auth.users → profiles →
--            friendships → messages → reactions etc. The admin_audit_log
--            captures the event so post-hoc forensics still work.
--
-- Policy:
--   * super_admin cannot self-delete via this RPC — they must demote
--     themselves to a regular user first (or have another super_admin
--     run admin_delete_user on them). Prevents a momentary lapse from
--     leaving the project with zero super_admins.
--   * All other roles (user, admin) can self-delete.
-- =====================================================================

create or replace function public.delete_my_account()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        snapshot jsonb;
begin
    if me is null then raise exception 'not_authenticated'; end if;

    /* Snapshot before delete so the audit row still shows who + what. */
    select jsonb_build_object(
        'nickname', nickname,
        'email', email,
        'role', role,
        'self_deleted', true,
        'created_at', created_at
    ) into snapshot from public.profiles where id = me;

    /* Safety: block self-delete for super_admin. */
    if exists(
        select 1 from public.profiles where id = me and role = 'super_admin'
    ) then
        raise exception 'super_admin_cannot_self_delete';
    end if;

    /* Write audit BEFORE the delete — otherwise the admin_id FK set
       null behaviour would still let the row survive, but writing
       the snapshot first is cleaner for forensic reading. */
    insert into public.admin_audit_log (admin_id, action, target_id, metadata)
    values (me, 'self_delete', me, coalesce(snapshot, '{}'::jsonb));

    /* auth.users delete cascades to every FK'd table. */
    delete from auth.users where id = me;

    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.delete_my_account() to authenticated;

-- ============================================================
-- 11. Reply + message delete (added 2026-04-22)
-- See supabase/migrations/2026-04-22-reply-and-message-actions.sql
-- ============================================================
-- =====================================================================
-- Migration: Message actions — reply_to + delete-for-everyone
-- Date:      2026-04-22
-- Purpose:   Bring the messenger up to WhatsApp / KakaoTalk parity on
--            per-message actions.
--
-- Additions:
--   * direct_messages.reply_to_id  (FK to own id, SET NULL on cascade)
--   * chat_messages.reply_to_id   (FK to own id, SET NULL on cascade)
--   * RPCs for soft-delete so the client doesn't have to update rows
--     directly (the RLS policies we already have permit the author
--     to update deleted_at, but routing through an RPC lets us add
--     sanity guards + keeps the audit trail consistent if we ever
--     want to log deletions).
--
-- Delete semantics:
--   * delete_dm(id)      — only the SENDER can delete. Sets deleted_at
--                          + clears body/attachment_*. UI renders the
--                          row as a '삭제된 메시지' tombstone for both
--                          sides. 5-minute grace: after that, blocks
--                          (matches KakaoTalk's 5 min rule).
--   * delete_group_msg(id) — sender OR room creator can delete. Same
--                          clearing + tombstone shape.
--
-- reply_to rendering happens entirely client-side: when a row has
-- reply_to_id set, the client fetches the referenced row (cheap, one
-- row by id) and renders a small quote bar above the bubble.
-- =====================================================================


-- Reply columns — nullable, FK SET NULL so deleting the quoted
-- message doesn't cascade-delete every reply that referenced it.
alter table public.direct_messages
    add column if not exists reply_to_id bigint
        references public.direct_messages(id) on delete set null;

alter table public.chat_messages
    add column if not exists reply_to_id bigint
        references public.chat_messages(id) on delete set null;

create index if not exists direct_messages_reply_idx
    on public.direct_messages (reply_to_id) where reply_to_id is not null;
create index if not exists chat_messages_reply_idx
    on public.chat_messages (reply_to_id) where reply_to_id is not null;


-- Delete DM: only the sender, within the 5-minute grace window.
-- Clears body + attachment fields so the row no longer leaks data;
-- deleted_at is the signal the client uses to render the tombstone.
create or replace function public.delete_dm(p_msg_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        msg public.direct_messages%rowtype;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    select * into msg from public.direct_messages where id = p_msg_id;
    if not found then raise exception 'not_found'; end if;
    if msg.from_id <> me then raise exception 'not_author'; end if;
    if msg.deleted_at is not null then return jsonb_build_object('ok', true, 'already', true); end if;
    /* 5-minute author grace. Same window KakaoTalk uses so the
       behaviour feels familiar. */
    if msg.created_at < now() - interval '5 minutes' then
        raise exception 'too_old';
    end if;

    update public.direct_messages
       set deleted_at = now(),
           body = null,
           attachment_url = null, attachment_type = null,
           attachment_size = null, attachment_name = null
     where id = p_msg_id;
    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.delete_dm(bigint) to authenticated;


-- Delete group message: sender OR room creator can delete. Room
-- creator can moderate content posted by members — matches Discord
-- / Slack "admin removes message" convention.
create or replace function public.delete_group_msg(p_msg_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        msg public.chat_messages%rowtype;
        is_room_creator boolean;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    select * into msg from public.chat_messages where id = p_msg_id;
    if not found then raise exception 'not_found'; end if;
    if msg.deleted_at is not null then return jsonb_build_object('ok', true, 'already', true); end if;

    select (created_by = me) into is_room_creator
      from public.chat_rooms where id = msg.room_id;

    if msg.from_id <> me and not coalesce(is_room_creator, false) then
        raise exception 'not_authorized';
    end if;
    /* 5 min grace ONLY applies to the author; room creators can
       moderate older messages. */
    if msg.from_id = me and not coalesce(is_room_creator, false)
       and msg.created_at < now() - interval '5 minutes' then
        raise exception 'too_old';
    end if;

    update public.chat_messages
       set deleted_at = now(),
           body = null,
           attachment_url = null, attachment_type = null,
           attachment_size = null, attachment_name = null
     where id = p_msg_id;
    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.delete_group_msg(bigint) to authenticated;

-- ============================================================
-- 12. Per-thread mute + group kick (added 2026-04-22)
-- See supabase/migrations/2026-04-22-mute-and-kick.sql
-- ============================================================
-- =====================================================================
-- Migration: Per-thread mute + group chat kick (Phase G)
-- Date:      2026-04-22
-- Purpose:
--   1. thread_mutes table — per-user list of DMs / group rooms the
--      user has silenced. Messages still arrive via Realtime and the
--      inbox badge still counts them; only OS / in-page notifications
--      (LpNotify) consult this list before firing.
--   2. kick_group_chat_member(room, target) RPC — lets a group chat
--      owner remove another member (matches Slack "Remove from
--      channel" / Discord "Kick member" conventions).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. thread_mutes
-- ---------------------------------------------------------------------
-- We use a flat (user_id, kind, key) composite PK instead of one row
-- per thread per side, because the inverse (I silenced friend X)
-- shouldn't reveal anything to X. RLS locks reads + writes to the
-- owner.
create table if not exists public.thread_mutes (
    user_id     uuid        not null references auth.users(id) on delete cascade,
    kind        text        not null check (kind in ('dm','group')),
    thread_key  text        not null check (char_length(thread_key) between 1 and 80),
    muted_at    timestamptz not null default now(),
    primary key (user_id, kind, thread_key)
);

create index if not exists thread_mutes_user_idx on public.thread_mutes (user_id);

alter table public.thread_mutes enable row level security;

drop policy if exists "thread_mutes_select_own" on public.thread_mutes;
drop policy if exists "thread_mutes_insert_own" on public.thread_mutes;
drop policy if exists "thread_mutes_delete_own" on public.thread_mutes;

create policy "thread_mutes_select_own"
    on public.thread_mutes for select
    using (user_id = auth.uid());

create policy "thread_mutes_insert_own"
    on public.thread_mutes for insert
    with check (user_id = auth.uid());

create policy "thread_mutes_delete_own"
    on public.thread_mutes for delete
    using (user_id = auth.uid());


-- ---------------------------------------------------------------------
-- 2. kick_group_chat_member — owner-only removal
-- ---------------------------------------------------------------------
-- We intentionally don't allow a regular admin role in a group chat to
-- kick (we haven't modelled admin distinct from owner yet). Only the
-- row whose chat_rooms.created_by matches auth.uid() can kick. The
-- creator cannot kick themselves via this RPC — to leave the group
-- they use the existing leave_group_chat RPC, which transfers
-- ownership to another member if any remain.
create or replace function public.kick_group_chat_member(
    p_room uuid, p_target uuid
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        room_creator uuid;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if p_target = me then raise exception 'cannot_kick_self'; end if;

    select created_by into room_creator
      from public.chat_rooms where id = p_room;
    if not found then raise exception 'room_not_found'; end if;
    if room_creator <> me then raise exception 'not_owner'; end if;

    /* Target must be a current member. If they aren't, surface a
       friendly error instead of silently no-op'ing so the UI can
       tell the owner why the button did nothing. */
    if not exists (
        select 1 from public.chat_members
        where room_id = p_room and user_id = p_target
    ) then
        raise exception 'not_a_member';
    end if;

    delete from public.chat_members
     where room_id = p_room and user_id = p_target;

    return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.kick_group_chat_member(uuid, uuid) to authenticated;

-- ============================================================
-- 13. get_dm_thread_messages RPC (2026-04-22)
-- See supabase/migrations/2026-04-22-dm-thread-rpc.sql
-- ============================================================
-- =====================================================================
-- Migration: get_dm_thread_messages RPC
-- Date:      2026-04-22
-- Purpose:   Mobile Chrome Android + Samsung Internet showed empty
--            chat panes when opening a DM thread, despite the sidebar
--            summary (served by the existing dm_inbox SECURITY DEFINER
--            RPC) being populated correctly. Direct-table SELECT
--            through PostgREST was returning zero rows on mobile even
--            though the data was there — we suspect an RLS evaluation
--            edge case in the mobile WebView's auth context.
--
--            Routing the main thread-load path through a SECURITY
--            DEFINER RPC sidesteps both the RLS context differences
--            AND the client-side md5 thread_id computation that used
--            to be the primary bug surface. Same pattern the inbox
--            already uses successfully.
--
-- The RPC returns messages between the caller (auth.uid()) and
-- p_friend, ordered oldest-first (so the client can render directly
-- without reversing). Supports cursor pagination via p_before.
-- =====================================================================

create or replace function public.get_dm_thread_messages(
    p_friend  uuid,
    p_before  timestamptz default null,
    p_limit   int default 50
) returns table (
    id               bigint,
    thread_id        uuid,
    from_id          uuid,
    to_id            uuid,
    body             text,
    created_at       timestamptz,
    read_at          timestamptz,
    deleted_at       timestamptz,
    attachment_url   text,
    attachment_type  text,
    attachment_size  bigint,
    attachment_name  text,
    reply_to_id      bigint
)
language sql security definer
set search_path = public
as $$
    /* Filter by the (auth.uid, p_friend) pair both ways. Server-side,
       so no client-side thread_id ambiguity. Deleted rows stay in the
       result with deleted_at set — client renders them as a tombstone. */
    with me as (select auth.uid() as uid)
    select d.id, d.thread_id, d.from_id, d.to_id, d.body,
           d.created_at, d.read_at, d.deleted_at,
           d.attachment_url, d.attachment_type, d.attachment_size, d.attachment_name,
           d.reply_to_id
    from public.direct_messages d, me
    where ( (d.from_id = me.uid and d.to_id = p_friend)
         or (d.from_id = p_friend and d.to_id = me.uid) )
      and (p_before is null or d.created_at < p_before)
    order by d.created_at asc
    limit greatest(1, least(p_limit, 200));
$$;

grant execute on function public.get_dm_thread_messages(uuid, timestamptz, int) to authenticated;

-- Friends-only live activity and public-room joins (2026-12-04)
-- Clients already write friendship requests, acceptances and blocks directly.
-- Validate transitions on the stored row, including requests crossed in send_friend_request().
create or replace function public.validate_friendship_transition()
returns trigger language plpgsql set search_path = '' as $$
declare
    actor uuid := auth.uid();
begin
    -- The privileged friend-request RPC performs its own transition checks.
    -- Administrative sessions and owner-run FK actions keep their existing semantics.
    if actor is null or current_user in ('postgres','supabase_admin','service_role') then return new; end if;
    if actor not in (new.user_a, new.user_b) then raise exception 'not_participant' using errcode='42501'; end if;
    if tg_op = 'UPDATE' then
        if (new.user_a,new.user_b) is distinct from (old.user_a,old.user_b) then
            raise exception 'friend_pair_immutable' using errcode='42501';
        end if;
        if old.status = 'blocked' and old.blocked_by is distinct from actor then
            raise exception 'blocked' using errcode='42501';
        end if;
        new.created_at := old.created_at;
    end if;
    if new.status = 'blocked' and new.blocked_by = actor then
        if tg_op = 'INSERT' and new.requester_id <> actor then raise exception 'invalid_requester' using errcode='42501'; end if;
        if tg_op = 'UPDATE' then new.requester_id := old.requester_id; end if;
        new.blocked_at := statement_timestamp();
        return new;
    end if;
    if tg_op = 'INSERT' and new.status = 'pending' and new.requester_id = actor
       and new.blocked_by is null then
        new.created_at := statement_timestamp(); new.accepted_at := null; new.blocked_at := null;
        return new;
    end if;
    if tg_op = 'UPDATE' and old.status = 'pending' and old.requester_id <> actor
       and new.status = 'accepted' and new.requester_id = old.requester_id and new.blocked_by is null
       and public.is_active() then
        new.accepted_at := statement_timestamp(); new.blocked_at := null;
        return new;
    end if;
    if tg_op = 'UPDATE' and old.status = 'accepted' and new.status = 'accepted'
       and new.requester_id = old.requester_id and new.blocked_by is null then return old; end if;
    raise exception 'invalid_friendship_transition' using errcode='42501';
end;
$$;
revoke all on function public.validate_friendship_transition() from public, anon, authenticated;
drop trigger if exists validate_friendship_transition on public.friendships;
create trigger validate_friendship_transition before insert or update on public.friendships
for each row execute function public.validate_friendship_transition();
revoke truncate, trigger, references on public.friendships from public, anon, authenticated;

drop policy if exists friendships_delete_own on public.friendships;
create policy friendships_delete_own on public.friendships for delete
    using (auth.uid() in (user_a,user_b) and (status <> 'blocked' or blocked_by = auth.uid()));

-- Private, short-lived session leases. There is no URL, invite token, PIN or room title here.
create table if not exists public.friend_activity_sessions (
    user_id uuid not null references public.profiles(id) on delete cascade,
    session_id uuid not null,
    revision bigint not null,
    is_online boolean not null,
    game_id text collate "C",
    room_code text collate "C",
    room_fp text collate "C",
    activity_id uuid not null,
    online_since timestamptz,
    last_online_at timestamptz,
    changed_at timestamptz not null,
    updated_at timestamptz not null,
    primary key(user_id, session_id)
);
create index if not exists friend_activity_expiry_idx on public.friend_activity_sessions(updated_at);
alter table public.friend_activity_sessions enable row level security;
revoke all on public.friend_activity_sessions from public, anon, authenticated, service_role;


create or replace function public.publish_friend_activity(
    p_session uuid, p_revision bigint, p_game_id text, p_room_code text, p_room_fp text,
    p_online boolean default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    stamp timestamptz;
    account_status text;
    active boolean := coalesce(p_online, p_game_id is not null);
    previous public.friend_activity_sessions%rowtype;
    episode timestamptz;
    changed boolean;
begin
    if me is null then raise exception 'not_authenticated' using errcode='42501'; end if;
    if p_session is null or p_revision is null or p_revision < 0
       or (p_game_id is not null and p_game_id collate "C" !~ '^[a-z0-9][a-z0-9-]{0,31}$')
       or (p_room_code is null) <> (p_room_fp is null)
       or (p_room_code is not null and (p_game_id is null
           or p_room_code collate "C" !~ '^[2-9A-HJKMNP-TV-Z]{6}$'
           or p_room_fp collate "C" !~ '^[A-Za-z0-9_-]{22}$'))
       or (not active and p_game_id is not null) then
        raise exception 'invalid_activity' using errcode='22023';
    end if;
    -- Serialize writes from this account's tabs, including changes to visibility.
    select coalesce(manual_status,'online') into account_status from public.profiles
       where id = me and banned_at is null and profile_complete for no key update;
    if not found then return; end if;
    stamp := clock_timestamp();
    if account_status = 'offline' then active := false; end if;
    -- Do-not-disturb or a multiplayer suspension: friends may see the status, never the game or room,
    -- even from an old client or a stale tab. Nothing is stored for such an account.
    if account_status = 'dnd' or public.is_mp_suspended(me) then
        p_game_id := null; p_room_code := null; p_room_fp := null;
    end if;
    if not active then p_game_id := null; p_room_code := null; p_room_fp := null; end if;

    select * into previous from public.friend_activity_sessions where user_id=me and session_id=p_session;
    if found and previous.revision >= p_revision then return; end if;
    if previous.user_id is null then
        -- Keep withdrawal revisions briefly so an earlier write arriving late cannot re-publish a room.
        delete from public.friend_activity_sessions s where (s.user_id,s.session_id) in
            (select old.user_id,old.session_id from public.friend_activity_sessions old
              where old.updated_at < stamp - interval '10 minutes' order by old.updated_at
              limit 128 for update skip locked);
        if (select count(*) from public.friend_activity_sessions where user_id=me) >= 64 then
            delete from public.friend_activity_sessions where user_id=me and session_id=(
                select s.session_id from public.friend_activity_sessions s where s.user_id=me
                order by s.is_online, s.updated_at, s.session_id limit 1);
        end if;
    end if;
    if active then
        -- Retain the login epoch through a short navigation gap and across multiple devices.
        select s.online_since into episode from public.friend_activity_sessions s
        where s.user_id=me and s.last_online_at > stamp - interval '75 seconds'
        order by s.last_online_at desc limit 1;
        episode := coalesce(episode,stamp);
    end if;
    changed := previous.user_id is null or previous.updated_at <= stamp - interval '75 seconds'
        or (previous.is_online,previous.game_id,previous.room_code,previous.room_fp)
            is distinct from (active,p_game_id,p_room_code,p_room_fp);
    insert into public.friend_activity_sessions(user_id,session_id,revision,is_online,game_id,room_code,room_fp,
        activity_id,online_since,last_online_at,changed_at,updated_at)
    values(me,p_session,p_revision,active,p_game_id,p_room_code,p_room_fp,
        case when changed then gen_random_uuid() else previous.activity_id end,
        case when active then episode else previous.online_since end,
        case when active then stamp else previous.last_online_at end,
        case when changed then stamp else previous.changed_at end,stamp)
    on conflict(user_id,session_id) do update set revision=excluded.revision,is_online=excluded.is_online,
        game_id=excluded.game_id,room_code=excluded.room_code,room_fp=excluded.room_fp,activity_id=excluded.activity_id,
        online_since=excluded.online_since,last_online_at=excluded.last_online_at,
        changed_at=excluded.changed_at,updated_at=excluded.updated_at;
end;
$$;
revoke all on function public.publish_friend_activity(uuid,bigint,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.publish_friend_activity(uuid,bigint,text,text,text,boolean) to authenticated;

-- Switching to do-not-disturb revokes existing room handles on every device at once (the account stays online).
create or replace function public.mask_friend_activity_dnd()
returns trigger language plpgsql security definer set search_path='' as $$
begin
    update public.friend_activity_sessions set game_id=null, room_code=null, room_fp=null,
        activity_id=gen_random_uuid(), updated_at=statement_timestamp()
    where user_id=new.id;
    return new;
end;
$$;
revoke all on function public.mask_friend_activity_dnd() from public,anon,authenticated,service_role;
drop trigger if exists mask_friend_activity_dnd on public.profiles;
create trigger mask_friend_activity_dnd after update of manual_status on public.profiles for each row
    when (new.manual_status='dnd' and old.manual_status is distinct from new.manual_status)
    execute function public.mask_friend_activity_dnd();

-- Going invisible revokes existing room handles at once, including from other devices.
create or replace function public.hide_friend_activity()
returns trigger language plpgsql security definer set search_path='' as $$
begin
    update public.friend_activity_sessions set is_online=false, game_id=null, room_code=null, room_fp=null,
        activity_id=gen_random_uuid(), online_since=null, last_online_at=null, updated_at=statement_timestamp()
    where user_id=new.id;
    return new;
end;
$$;
revoke all on function public.hide_friend_activity() from public,anon,authenticated,service_role;
drop trigger if exists hide_friend_activity on public.profiles;
create trigger hide_friend_activity after update of manual_status,banned_at on public.profiles for each row
    when ((new.manual_status='offline' and old.manual_status is distinct from new.manual_status)
        or (new.banned_at is not null and old.banned_at is null))
    execute function public.hide_friend_activity();

-- Placeholder for the moderation helper (the real one is defined in the moderation section at the end of this
-- file and replaces it). Same text as in 2026-12-05-friend-visibility.sql.
do $stub$
begin
    if to_regprocedure('public.is_mp_suspended(uuid)') is null then
        create function public.is_mp_suspended(p_user uuid)
        returns boolean language sql stable security definer set search_path = '' as 'select false';
    end if;
end
$stub$;
revoke all on function public.is_mp_suspended(uuid) from public, anon, authenticated, service_role;

-- Read side: the single shared selector for the roster and for the click-time recheck.
-- A target that is offline is dropped; one that is dnd or multiplayer-suspended shows its status only.
-- A suspended VIEWER sees nothing (get_friend_activities and get_friend_join_target both read this).
create or replace function public.current_friend_sessions(p_target uuid)
returns table(friend_id uuid,game_id text,status text,activity_id uuid,online_since timestamptz,room_code text,room_fp text)
language sql stable security definer set search_path='' as $$
    select p.id,
           case when v.visible then s.game_id end,
           coalesce(p.manual_status,'online'),s.activity_id,s.online_since,
           case when v.visible then s.room_code end,
           case when v.visible then s.room_fp end
    from public.friendships f
    join public.profiles p on p.id=case when f.user_a=auth.uid() then f.user_b else f.user_a end
    cross join lateral (
        select a.* from public.friend_activity_sessions a where a.user_id=p.id and a.is_online
           and a.updated_at > statement_timestamp()-interval '75 seconds'
        order by (a.game_id is not null) desc,a.changed_at desc,a.session_id limit 1
    ) s
    cross join lateral (
        select coalesce(p.manual_status,'online')='online' and not public.is_mp_suspended(p.id) as visible
    ) v
    where auth.uid() in (f.user_a,f.user_b) and f.status='accepted' and public.is_active()
      and not public.is_mp_suspended(auth.uid())
      and (p_target is null or p_target=p.id) and p.profile_complete and p.banned_at is null
      and coalesce(p.manual_status,'online') <> 'offline';
$$;
revoke all on function public.current_friend_sessions(uuid) from public,anon,authenticated,service_role;

create or replace function public.get_friend_activities()
returns table(friend_id uuid,game_id text,can_join boolean,activity_id uuid,status text,online_since timestamptz)
language sql stable security definer set search_path='' as $$
    select s.friend_id,s.game_id,s.room_code is not null and s.status='online',s.activity_id,s.status,s.online_since
    from public.current_friend_sessions(null) s;
$$;
revoke all on function public.get_friend_activities() from public,anon,authenticated,service_role;
grant execute on function public.get_friend_activities() to authenticated;

-- Membership and the displayed activity are checked again when the user clicks.
-- Client verifies the live host's signed public listing; the room host admits the player.
create or replace function public.get_friend_join_target(p_friend_id uuid,p_activity_id uuid)
returns table(game_id text,room_code text,room_fp text)
language sql stable security definer set search_path='' as $$
    select s.game_id,s.room_code,s.room_fp from public.current_friend_sessions(p_friend_id) s
    where s.friend_id=p_friend_id and s.activity_id=p_activity_id and s.status='online' and s.room_code is not null;
$$;
revoke all on function public.get_friend_join_target(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_friend_join_target(uuid,uuid) to authenticated;

-- ============================================================
-- 14. Reaction-speed game (2026-04-22)
-- See supabase/migrations/2026-04-22-reaction-game.sql
-- ============================================================
-- =====================================================================
-- Migration: Reaction-speed game (first record-keeping skill game)
-- Date:      2026-04-22
-- Purpose:   Stand up the first login-required skill game. User clicks
--            when a red box turns green, we record reaction ms, keep a
--            personal best + global + friend leaderboards.
--
-- Design notes:
--   * Every read path is a SECURITY DEFINER RPC (see
--     memory/messaging_rpc_pattern.md — mobile WebView's RLS
--     evaluation silently drops rows on direct-table SELECT, while
--     RPCs work). New-game code should ALWAYS follow this pattern
--     from day one.
--   * Client-reported reaction_ms is trusted with a 100 ms floor (no
--     human reacts faster than that). Rate-limited to 10 attempts per
--     minute per user so bots can't flood the leaderboard.
--   * reaction_records is a flattened snapshot of each user's best /
--     average / count, maintained by a trigger — leaderboard reads
--     don't need to MAX/AVG over thousands of rows.
-- =====================================================================


-- Raw attempt log — one row per try. Keeps history for "최근 기록" UI.
create table if not exists public.reaction_attempts (
    id            bigserial   primary key,
    user_id       uuid        not null references auth.users(id) on delete cascade,
    reaction_ms   int         not null check (reaction_ms between 100 and 5000),
    wait_delay_ms int         not null check (wait_delay_ms between 500 and 8000),
    created_at    timestamptz not null default now()
);

create index if not exists reaction_attempts_user_idx
    on public.reaction_attempts (user_id, created_at desc);
create index if not exists reaction_attempts_ms_idx
    on public.reaction_attempts (reaction_ms asc);
create index if not exists reaction_attempts_today_idx
    on public.reaction_attempts (created_at)
    where created_at > now() - interval '2 days';  /* for today's board */

alter table public.reaction_attempts enable row level security;

-- Anyone can SELECT (leaderboards are world-readable). Insertion
-- happens only via RPC, which enforces rate limits + integrity checks.
drop policy if exists "reaction_attempts_select_all" on public.reaction_attempts;
create policy "reaction_attempts_select_all"
    on public.reaction_attempts for select using (true);


-- Per-user snapshot — best, count, avg. A trigger keeps this in sync.
create table if not exists public.reaction_records (
    user_id        uuid        primary key references auth.users(id) on delete cascade,
    best_ms        int         not null,
    total_attempts int         not null default 0,
    avg_ms         int,
    updated_at     timestamptz not null default now()
);

create index if not exists reaction_records_best_idx on public.reaction_records (best_ms asc);

alter table public.reaction_records enable row level security;
drop policy if exists "reaction_records_select_all" on public.reaction_records;
create policy "reaction_records_select_all"
    on public.reaction_records for select using (true);


-- Trigger: after an attempt is inserted, update the user's summary
-- row. Handles both first insert (INSERT summary) and subsequent
-- (UPDATE if better / bump count + avg).
create or replace function public._reaction_refresh_record()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
    insert into public.reaction_records (user_id, best_ms, total_attempts, avg_ms, updated_at)
    values (new.user_id, new.reaction_ms, 1, new.reaction_ms, now())
    on conflict (user_id) do update
      set best_ms        = least(public.reaction_records.best_ms, new.reaction_ms),
          total_attempts = public.reaction_records.total_attempts + 1,
          avg_ms         = (
              select avg(reaction_ms)::int
              from public.reaction_attempts
              where user_id = new.user_id
          ),
          updated_at = now();
    return new;
end;
$$;
drop trigger if exists reaction_refresh_record on public.reaction_attempts;
create trigger reaction_refresh_record
    after insert on public.reaction_attempts
    for each row execute function public._reaction_refresh_record();


-- RPC: submit a new attempt. Rate-limited (10/minute), floor-checked
-- (>=100 ms), and authenticated. Returns the new personal-best flag
-- so the UI can celebrate.
create or replace function public.record_reaction_attempt(
    p_ms int, p_delay_ms int
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        prior_best int;
        recent_count int;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if p_ms < 100 or p_ms > 5000 then raise exception 'bad_reaction_ms'; end if;
    if p_delay_ms < 500 or p_delay_ms > 8000 then raise exception 'bad_delay_ms'; end if;

    /* Rate limit: 10 attempts per minute. Cheap count on the user_idx. */
    select count(*) into recent_count
      from public.reaction_attempts
     where user_id = me and created_at > now() - interval '1 minute';
    if recent_count >= 10 then raise exception 'rate_limited'; end if;

    select best_ms into prior_best from public.reaction_records where user_id = me;

    insert into public.reaction_attempts (user_id, reaction_ms, wait_delay_ms)
    values (me, p_ms, p_delay_ms);

    return jsonb_build_object(
        'ok', true,
        'reaction_ms', p_ms,
        'is_personal_best', prior_best is null or p_ms < prior_best,
        'prior_best', prior_best
    );
end;
$$;
grant execute on function public.record_reaction_attempt(int, int) to authenticated;


-- RPC: fetch one of the three leaderboard scopes with profile join.
-- scope: 'world' | 'today' | 'friends'.
create or replace function public.reaction_leaderboard(
    p_scope text default 'world',
    p_limit int   default 50
) returns table (
    rnk          int,
    user_id      uuid,
    nickname     text,
    avatar_url   text,
    best_ms      int,
    total_attempts int,
    achieved_at  timestamptz
)
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
    if p_scope not in ('world','today','friends') then raise exception 'bad_scope'; end if;
    if p_scope = 'friends' and me is null then raise exception 'not_authenticated'; end if;

    if p_scope = 'world' then
        return query
            select (row_number() over (order by r.best_ms asc, r.updated_at asc))::int,
                   r.user_id, p.nickname, p.avatar_url, r.best_ms, r.total_attempts, r.updated_at
            from public.reaction_records r
            join public.profiles p on p.id = r.user_id
            order by r.best_ms asc, r.updated_at asc
            limit greatest(1, least(p_limit, 100));
    elsif p_scope = 'today' then
        /* Today = Asia/Seoul day boundary. Aggregate each user's best
           of attempts that landed today, then sort by that. */
        return query
            with today_attempts as (
                select user_id, min(reaction_ms) as best_today, min(created_at) as first_at
                from public.reaction_attempts
                where (created_at at time zone 'Asia/Seoul')::date
                    = (now() at time zone 'Asia/Seoul')::date
                group by user_id
            )
            select (row_number() over (order by t.best_today asc, t.first_at asc))::int,
                   t.user_id, p.nickname, p.avatar_url, t.best_today,
                   coalesce(r.total_attempts, 0), t.first_at
            from today_attempts t
            join public.profiles p on p.id = t.user_id
            left join public.reaction_records r on r.user_id = t.user_id
            order by t.best_today asc, t.first_at asc
            limit greatest(1, least(p_limit, 100));
    else /* friends */
        return query
            with friend_ids as (
                select case when user_a = me then user_b else user_a end as fid
                from public.friendships
                where (user_a = me or user_b = me) and status = 'accepted'
                union
                select me
            )
            select (row_number() over (order by r.best_ms asc, r.updated_at asc))::int,
                   r.user_id, p.nickname, p.avatar_url, r.best_ms, r.total_attempts, r.updated_at
            from public.reaction_records r
            join public.profiles p on p.id = r.user_id
            where r.user_id in (select fid from friend_ids)
            order by r.best_ms asc, r.updated_at asc
            limit greatest(1, least(p_limit, 100));
    end if;
end;
$$;
grant execute on function public.reaction_leaderboard(text, int) to authenticated, anon;


-- RPC: fetch the current user's own state (best + recent + rank).
-- Bundled so the game page only needs one round-trip on open.
create or replace function public.reaction_my_stats()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        rec public.reaction_records%rowtype;
        rank_world int;
        recents jsonb;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    select * into rec from public.reaction_records where user_id = me;
    if not found then
        return jsonb_build_object('has_record', false);
    end if;
    select 1 + count(*) into rank_world
      from public.reaction_records
     where best_ms < rec.best_ms;

    select jsonb_agg(x order by created_at desc) into recents
    from (
        select reaction_ms, created_at
        from public.reaction_attempts
        where user_id = me
        order by created_at desc
        limit 20
    ) x;

    return jsonb_build_object(
        'has_record', true,
        'best_ms', rec.best_ms,
        'avg_ms', rec.avg_ms,
        'total_attempts', rec.total_attempts,
        'world_rank', rank_world,
        'recent_attempts', coalesce(recents, '[]'::jsonb)
    );
end;
$$;
grant execute on function public.reaction_my_stats() to authenticated;

-- ============================================================
-- 15. Snake game (2026-04-22)
-- See supabase/migrations/2026-04-22-snake-game.sql
-- ============================================================
-- =====================================================================
-- Migration: Snake game (record-keeping skill game #2)
-- Date:      2026-04-22
-- Purpose:   Classic Snake — arrow / swipe controls, eat food to grow,
--            die on wall or self collision. Session-based score, best
--            per user in a summary table, three-scope leaderboards.
--
-- Same SECURITY DEFINER RPC pattern as the reaction game + dm_inbox
-- (see memory/messaging_rpc_pattern.md). Every read goes through an
-- RPC so mobile WebView RLS quirks never bite.
-- =====================================================================

create table if not exists public.snake_attempts (
    id             bigserial   primary key,
    user_id        uuid        not null references auth.users(id) on delete cascade,
    /* score = foods_eaten * 10 — deterministic + server-verifiable.
       100k cap lets even a perfect 20x20 clear (400 * 10 = 4000) fit
       with a huge margin in case a bigger board is added later. */
    score          int         not null check (score >= 0 and score <= 100000),
    foods_eaten    int         not null check (foods_eaten >= 0 and foods_eaten <= 10000),
    duration_ms    int         not null check (duration_ms between 0 and 3600000),
    created_at     timestamptz not null default now()
);

create index if not exists snake_attempts_user_idx
    on public.snake_attempts (user_id, created_at desc);
create index if not exists snake_attempts_score_idx
    on public.snake_attempts (score desc);

alter table public.snake_attempts enable row level security;
drop policy if exists "snake_attempts_select_all" on public.snake_attempts;
create policy "snake_attempts_select_all"
    on public.snake_attempts for select using (true);


create table if not exists public.snake_records (
    user_id           uuid        primary key references auth.users(id) on delete cascade,
    best_score        int         not null,
    best_foods_eaten  int,
    total_games       int         not null default 0,
    total_playtime_ms bigint      not null default 0,
    updated_at        timestamptz not null default now()
);

create index if not exists snake_records_best_idx on public.snake_records (best_score desc);

alter table public.snake_records enable row level security;
drop policy if exists "snake_records_select_all" on public.snake_records;
create policy "snake_records_select_all"
    on public.snake_records for select using (true);


-- Trigger: maintain the per-user summary after each attempt.
create or replace function public._snake_refresh_record()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
    insert into public.snake_records (user_id, best_score, best_foods_eaten,
                                       total_games, total_playtime_ms, updated_at)
    values (new.user_id, new.score, new.foods_eaten,
            1, new.duration_ms, now())
    on conflict (user_id) do update
      set best_score        = greatest(public.snake_records.best_score, new.score),
          best_foods_eaten  = case when new.score > public.snake_records.best_score
                                   then new.foods_eaten
                                   else public.snake_records.best_foods_eaten end,
          total_games       = public.snake_records.total_games + 1,
          total_playtime_ms = public.snake_records.total_playtime_ms + new.duration_ms,
          updated_at        = now();
    return new;
end;
$$;
drop trigger if exists snake_refresh_record on public.snake_attempts;
create trigger snake_refresh_record
    after insert on public.snake_attempts
    for each row execute function public._snake_refresh_record();


-- RPC: record a finished game. Client reports foods_eaten + duration;
-- server derives score + rate-limits (30 games per hour).
create or replace function public.record_snake_attempt(
    p_foods_eaten int, p_duration_ms int
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        prior_best int;
        recent_count int;
        calc_score int;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if p_foods_eaten < 0 or p_foods_eaten > 10000 then raise exception 'bad_foods_eaten'; end if;
    if p_duration_ms < 0 or p_duration_ms > 3600000 then raise exception 'bad_duration'; end if;
    /* Each food requires at least ~200 ms of ticks to reach (the
       fastest level is 80 ms/tick × a few ticks min), so reject
       obvious bots that claim 100 foods in 1 second. Generous bound
       so legitimate fast players aren't rejected. */
    if p_foods_eaten > 0 and p_duration_ms < p_foods_eaten * 80 then
        raise exception 'impossible_pace';
    end if;

    select count(*) into recent_count
      from public.snake_attempts
     where user_id = me and created_at > now() - interval '1 hour';
    if recent_count >= 30 then raise exception 'rate_limited'; end if;

    calc_score := p_foods_eaten * 10;

    select best_score into prior_best from public.snake_records where user_id = me;

    insert into public.snake_attempts (user_id, score, foods_eaten, duration_ms)
    values (me, calc_score, p_foods_eaten, p_duration_ms);

    return jsonb_build_object(
        'ok', true,
        'score', calc_score,
        'is_personal_best', prior_best is null or calc_score > prior_best,
        'prior_best', coalesce(prior_best, 0)
    );
end;
$$;
grant execute on function public.record_snake_attempt(int, int) to authenticated;


-- RPC: leaderboard with three scopes (world / today / friends).
-- Ordered by score DESC, tie-breaker by earlier record time
-- (achieving higher score earlier = more impressive).
create or replace function public.snake_leaderboard(
    p_scope text default 'world',
    p_limit int   default 50
) returns table (
    rnk               int,
    user_id           uuid,
    nickname          text,
    avatar_url        text,
    best_score        int,
    best_foods_eaten  int,
    total_games       int,
    achieved_at       timestamptz
)
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
    if p_scope not in ('world','today','friends') then raise exception 'bad_scope'; end if;
    if p_scope = 'friends' and me is null then raise exception 'not_authenticated'; end if;

    if p_scope = 'world' then
        return query
            select (row_number() over (order by r.best_score desc, r.updated_at asc))::int,
                   r.user_id, p.nickname, p.avatar_url,
                   r.best_score, r.best_foods_eaten, r.total_games, r.updated_at
            from public.snake_records r
            join public.profiles p on p.id = r.user_id
            order by r.best_score desc, r.updated_at asc
            limit greatest(1, least(p_limit, 100));
    elsif p_scope = 'today' then
        return query
            with today_attempts as (
                select user_id, max(score) as best_today, max(foods_eaten) as foods_today,
                       min(created_at) as first_at
                from public.snake_attempts
                where (created_at at time zone 'Asia/Seoul')::date
                    = (now() at time zone 'Asia/Seoul')::date
                group by user_id
            )
            select (row_number() over (order by t.best_today desc, t.first_at asc))::int,
                   t.user_id, p.nickname, p.avatar_url,
                   t.best_today, t.foods_today, coalesce(r.total_games, 0), t.first_at
            from today_attempts t
            join public.profiles p on p.id = t.user_id
            left join public.snake_records r on r.user_id = t.user_id
            order by t.best_today desc, t.first_at asc
            limit greatest(1, least(p_limit, 100));
    else /* friends */
        return query
            with friend_ids as (
                select case when user_a = me then user_b else user_a end as fid
                from public.friendships
                where (user_a = me or user_b = me) and status = 'accepted'
                union
                select me
            )
            select (row_number() over (order by r.best_score desc, r.updated_at asc))::int,
                   r.user_id, p.nickname, p.avatar_url,
                   r.best_score, r.best_foods_eaten, r.total_games, r.updated_at
            from public.snake_records r
            join public.profiles p on p.id = r.user_id
            where r.user_id in (select fid from friend_ids)
            order by r.best_score desc, r.updated_at asc
            limit greatest(1, least(p_limit, 100));
    end if;
end;
$$;
grant execute on function public.snake_leaderboard(text, int) to authenticated, anon;


-- RPC: bundled personal stats for the game page open.
create or replace function public.snake_my_stats()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        rec public.snake_records%rowtype;
        rank_world int;
        recents jsonb;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    select * into rec from public.snake_records where user_id = me;
    if not found then return jsonb_build_object('has_record', false); end if;

    select 1 + count(*) into rank_world
      from public.snake_records
     where best_score > rec.best_score;

    select jsonb_agg(x order by created_at desc) into recents
    from (
        select score, foods_eaten, duration_ms, created_at
        from public.snake_attempts
        where user_id = me
        order by created_at desc
        limit 10
    ) x;

    return jsonb_build_object(
        'has_record', true,
        'best_score', rec.best_score,
        'best_foods_eaten', rec.best_foods_eaten,
        'total_games', rec.total_games,
        'total_playtime_ms', rec.total_playtime_ms,
        'world_rank', rank_world,
        'recent_attempts', coalesce(recents, '[]'::jsonb)
    );
end;
$$;
grant execute on function public.snake_my_stats() to authenticated;

-- ============================================================
-- 16. Pac-Man game (2026-04-22)
-- See supabase/migrations/2026-04-22-pacman-game.sql
-- ============================================================
-- =====================================================================
-- Migration: Pac-Man game (record-keeping skill game #3)
-- Date:      2026-04-22
-- Purpose:   Classic-inspired maze game. Player eats dots, avoids two
--            ghosts, power pellets make ghosts vulnerable for a few
--            seconds. Score = dots + ghost-eats. Die on ghost hit.
--
-- Same SECURITY DEFINER RPC pattern — see messaging_rpc_pattern.md.
-- =====================================================================

create table if not exists public.pacman_attempts (
    id            bigserial   primary key,
    user_id       uuid        not null references auth.users(id) on delete cascade,
    score         int         not null check (score >= 0 and score <= 999999),
    dots_eaten    int         not null check (dots_eaten >= 0 and dots_eaten <= 2000),
    ghosts_eaten  int         not null check (ghosts_eaten >= 0 and ghosts_eaten <= 1000),
    duration_ms   int         not null check (duration_ms between 0 and 3600000),
    won           boolean     not null default false,
    created_at    timestamptz not null default now()
);
create index if not exists pacman_attempts_user_idx on public.pacman_attempts (user_id, created_at desc);
create index if not exists pacman_attempts_score_idx on public.pacman_attempts (score desc);

alter table public.pacman_attempts enable row level security;
drop policy if exists "pacman_attempts_select_all" on public.pacman_attempts;
create policy "pacman_attempts_select_all"
    on public.pacman_attempts for select using (true);


create table if not exists public.pacman_records (
    user_id          uuid        primary key references auth.users(id) on delete cascade,
    best_score       int         not null,
    total_games      int         not null default 0,
    total_wins       int         not null default 0,
    total_playtime_ms bigint     not null default 0,
    updated_at       timestamptz not null default now()
);
create index if not exists pacman_records_best_idx on public.pacman_records (best_score desc);

alter table public.pacman_records enable row level security;
drop policy if exists "pacman_records_select_all" on public.pacman_records;
create policy "pacman_records_select_all"
    on public.pacman_records for select using (true);


create or replace function public._pacman_refresh_record()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
    insert into public.pacman_records
           (user_id, best_score, total_games, total_wins, total_playtime_ms, updated_at)
    values (new.user_id, new.score, 1, case when new.won then 1 else 0 end, new.duration_ms, now())
    on conflict (user_id) do update
      set best_score        = greatest(public.pacman_records.best_score, new.score),
          total_games       = public.pacman_records.total_games + 1,
          total_wins        = public.pacman_records.total_wins + case when new.won then 1 else 0 end,
          total_playtime_ms = public.pacman_records.total_playtime_ms + new.duration_ms,
          updated_at        = now();
    return new;
end;
$$;
drop trigger if exists pacman_refresh_record on public.pacman_attempts;
create trigger pacman_refresh_record
    after insert on public.pacman_attempts
    for each row execute function public._pacman_refresh_record();


-- RPC: record a finished game. Client reports dots/ghosts/duration/won,
-- server derives score (dots*10 + ghosts*200 + win bonus) so client
-- cannot make up a score.
create or replace function public.record_pacman_attempt(
    p_dots_eaten int, p_ghosts_eaten int, p_duration_ms int, p_won boolean
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        prior_best int;
        recent_count int;
        calc_score int;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if p_dots_eaten < 0 or p_dots_eaten > 2000 then raise exception 'bad_dots'; end if;
    if p_ghosts_eaten < 0 or p_ghosts_eaten > 1000 then raise exception 'bad_ghosts'; end if;
    if p_duration_ms < 0 or p_duration_ms > 3600000 then raise exception 'bad_duration'; end if;
    /* Absurd pacing guard — each dot/ghost takes at least ~100 ms of
       gameplay. 2 seconds minimum total game so bots can't flood. */
    if p_duration_ms < 2000 then raise exception 'too_short'; end if;
    if (p_dots_eaten + p_ghosts_eaten) > 0
       and p_duration_ms < (p_dots_eaten + p_ghosts_eaten) * 90 then
        raise exception 'impossible_pace';
    end if;

    select count(*) into recent_count
      from public.pacman_attempts
     where user_id = me and created_at > now() - interval '1 hour';
    if recent_count >= 30 then raise exception 'rate_limited'; end if;

    calc_score := p_dots_eaten * 10 + p_ghosts_eaten * 200 + case when p_won then 500 else 0 end;

    select best_score into prior_best from public.pacman_records where user_id = me;

    insert into public.pacman_attempts
        (user_id, score, dots_eaten, ghosts_eaten, duration_ms, won)
    values (me, calc_score, p_dots_eaten, p_ghosts_eaten, p_duration_ms, coalesce(p_won,false));

    return jsonb_build_object(
        'ok', true,
        'score', calc_score,
        'is_personal_best', prior_best is null or calc_score > prior_best,
        'prior_best', coalesce(prior_best, 0)
    );
end;
$$;
grant execute on function public.record_pacman_attempt(int, int, int, boolean) to authenticated;


create or replace function public.pacman_leaderboard(
    p_scope text default 'world',
    p_limit int   default 50
) returns table (
    rnk          int,
    user_id      uuid,
    nickname     text,
    avatar_url   text,
    best_score   int,
    total_games  int,
    total_wins   int,
    achieved_at  timestamptz
)
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
begin
    if p_scope not in ('world','today','friends') then raise exception 'bad_scope'; end if;
    if p_scope = 'friends' and me is null then raise exception 'not_authenticated'; end if;

    if p_scope = 'world' then
        return query
            select (row_number() over (order by r.best_score desc, r.updated_at asc))::int,
                   r.user_id, p.nickname, p.avatar_url,
                   r.best_score, r.total_games, r.total_wins, r.updated_at
            from public.pacman_records r
            join public.profiles p on p.id = r.user_id
            order by r.best_score desc, r.updated_at asc
            limit greatest(1, least(p_limit, 100));
    elsif p_scope = 'today' then
        return query
            with today_attempts as (
                select user_id, max(score) as best_today, min(created_at) as first_at
                from public.pacman_attempts
                where (created_at at time zone 'Asia/Seoul')::date
                    = (now() at time zone 'Asia/Seoul')::date
                group by user_id
            )
            select (row_number() over (order by t.best_today desc, t.first_at asc))::int,
                   t.user_id, p.nickname, p.avatar_url,
                   t.best_today, coalesce(r.total_games,0), coalesce(r.total_wins,0), t.first_at
            from today_attempts t
            join public.profiles p on p.id = t.user_id
            left join public.pacman_records r on r.user_id = t.user_id
            order by t.best_today desc, t.first_at asc
            limit greatest(1, least(p_limit, 100));
    else
        return query
            with friend_ids as (
                select case when user_a = me then user_b else user_a end as fid
                from public.friendships
                where (user_a = me or user_b = me) and status = 'accepted'
                union
                select me
            )
            select (row_number() over (order by r.best_score desc, r.updated_at asc))::int,
                   r.user_id, p.nickname, p.avatar_url,
                   r.best_score, r.total_games, r.total_wins, r.updated_at
            from public.pacman_records r
            join public.profiles p on p.id = r.user_id
            where r.user_id in (select fid from friend_ids)
            order by r.best_score desc, r.updated_at asc
            limit greatest(1, least(p_limit, 100));
    end if;
end;
$$;
grant execute on function public.pacman_leaderboard(text, int) to authenticated, anon;


create or replace function public.pacman_my_stats()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        rec public.pacman_records%rowtype;
        rank_world int;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    select * into rec from public.pacman_records where user_id = me;
    if not found then return jsonb_build_object('has_record', false); end if;
    select 1 + count(*) into rank_world
      from public.pacman_records
     where best_score > rec.best_score;
    return jsonb_build_object(
        'has_record', true,
        'best_score', rec.best_score,
        'total_games', rec.total_games,
        'total_wins', rec.total_wins,
        'world_rank', rank_world
    );
end;
$$;
grant execute on function public.pacman_my_stats() to authenticated;
-- =====================================================================
-- Migration: rank_info RPCs for action games (world rank + percentile)
-- Date:      2026-04-26
-- Purpose:   Expose a small RPC per action game that returns the
--            caller's world rank, total world players, and percentile
--            (top X%). Called from the game-over overlay so the player
--            sees their global standing immediately after every match.
--
-- Why a new RPC instead of extending each *_my_stats(): keeps the
-- existing my_stats schema untouched (other UI panels rely on it),
-- and the rank panel needs only 3 fields, so a tiny dedicated RPC is
-- cheaper to call (single round-trip during the post-game RPC chain).
--
-- Same SECURITY DEFINER pattern as the rest of the game RPCs — see
-- memory/messaging_rpc_pattern.md for why every read goes through an
-- RPC (mobile WebView RLS quirks).
-- =====================================================================

-- Snake -----------------------------------------------------------------
create or replace function public.snake_rank_info()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        my_best int;
        rank_w int;
        total_w int;
        pct numeric;
begin
    if me is null then return jsonb_build_object('has_record', false); end if;
    select best_score into my_best from public.snake_records where user_id = me;
    if my_best is null then return jsonb_build_object('has_record', false); end if;

    select 1 + count(*) into rank_w
      from public.snake_records where best_score > my_best;
    select count(*) into total_w from public.snake_records;

    pct := case when total_w > 0
                then round((rank_w::numeric / total_w) * 100, 1)
                else null end;

    return jsonb_build_object(
        'has_record', true,
        'best_score', my_best,
        'world_rank', rank_w,
        'total_world_players', total_w,
        'percentile', pct
    );
end;
$$;
grant execute on function public.snake_rank_info() to authenticated;


-- Dodge -----------------------------------------------------------------
create or replace function public.dodge_rank_info()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        my_best int;
        rank_w int;
        total_w int;
        pct numeric;
begin
    if me is null then return jsonb_build_object('has_record', false); end if;
    select best_score into my_best from public.dodge_records where user_id = me;
    if my_best is null then return jsonb_build_object('has_record', false); end if;

    select 1 + count(*) into rank_w
      from public.dodge_records where best_score > my_best;
    select count(*) into total_w from public.dodge_records;

    pct := case when total_w > 0
                then round((rank_w::numeric / total_w) * 100, 1)
                else null end;

    return jsonb_build_object(
        'has_record', true,
        'best_score', my_best,
        'world_rank', rank_w,
        'total_world_players', total_w,
        'percentile', pct
    );
end;
$$;
grant execute on function public.dodge_rank_info() to authenticated;


-- Burger ----------------------------------------------------------------
create or replace function public.burger_rank_info()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        my_best int;
        rank_w int;
        total_w int;
        pct numeric;
begin
    if me is null then return jsonb_build_object('has_record', false); end if;
    select best_score into my_best from public.burger_records where user_id = me;
    if my_best is null then return jsonb_build_object('has_record', false); end if;

    select 1 + count(*) into rank_w
      from public.burger_records where best_score > my_best;
    select count(*) into total_w from public.burger_records;

    pct := case when total_w > 0
                then round((rank_w::numeric / total_w) * 100, 1)
                else null end;

    return jsonb_build_object(
        'has_record', true,
        'best_score', my_best,
        'world_rank', rank_w,
        'total_world_players', total_w,
        'percentile', pct
    );
end;
$$;
grant execute on function public.burger_rank_info() to authenticated;


-- Pacman ----------------------------------------------------------------
create or replace function public.pacman_rank_info()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        my_best int;
        rank_w int;
        total_w int;
        pct numeric;
begin
    if me is null then return jsonb_build_object('has_record', false); end if;
    select best_score into my_best from public.pacman_records where user_id = me;
    if my_best is null then return jsonb_build_object('has_record', false); end if;

    select 1 + count(*) into rank_w
      from public.pacman_records where best_score > my_best;
    select count(*) into total_w from public.pacman_records;

    pct := case when total_w > 0
                then round((rank_w::numeric / total_w) * 100, 1)
                else null end;

    return jsonb_build_object(
        'has_record', true,
        'best_score', my_best,
        'world_rank', rank_w,
        'total_world_players', total_w,
        'percentile', pct
    );
end;
$$;
grant execute on function public.pacman_rank_info() to authenticated;

-- ============================================================
-- 2026-12-05 reports, sanctions, chat mute, multiplayer suspension, privileged profile columns
-- (mirror of migrations/2026-12-05-reports-sanctions.sql; keep the two identical)
-- ============================================================
-- Player moderation, phase 1: reports, graduated sanctions, operator queue.
-- Apply by hand in the Supabase SQL editor. Idempotent. ORDER INDEPENDENT with
-- 2026-12-05-friend-visibility.sql and 2026-12-05-unique-nicknames.sql (see the notes below);
-- it needs 2026-12-04-friend-activity.sql (friend_activity_sessions) and the admin/RBAC
-- migration (is_admin) to exist already.
--
-- What this adds
--   player_reports      one row per (reporter,target) while open. Evidence (last 20 messages
--                       of the reporter<->target DM, or of a shared group chat) is copied
--                       SERVER-SIDE in submit_player_report(); the client cannot supply it.
--                       Bodies are stripped of control characters and cut to 300 chars; an
--                       oversize array drops its oldest items instead of failing the report.
--   player_sanctions    warning | chat_mute | mp_suspend | ban | rename
--   moderation_audit    append-only log of every operator action
--   Enforcement         chat_mute  -> BEFORE INSERT triggers on direct_messages / chat_messages
--                       mp_suspend -> BEFORE INSERT trigger on game_invites; current_friend_sessions()
--                                     (drives get_friend_activities / get_friend_join_target) shows a
--                                     suspended TARGET's status only (no game, room or can_join) and a
--                                     suspended VIEWER nothing; publish_friend_activity() stores no
--                                     game or room for a suspended account
--                       ban        -> existing profiles.banned_at path (is_active())
--                       rename     -> profiles.nickname_needs_change, set and lifted through the
--                                     definer RPCs for any is_admin() caller (the nickname trigger
--                                     honours the transaction-local flag lp.mod_rename_flag).
--                                     A flag that was already set (duplicate-rename step of
--                                     unique-nicknames, or an earlier sanction) is NOT owned by the
--                                     new sanction and lifting it never clears it.
--   Privileged columns  profiles.role / banned_at / banned_by / ban_reason / nickname_needs_change /
--                       created_at are pinned for client roles (same block as
--                       2026-12-05-profile-privileged-columns.sql, which can be applied on its own first).
--
-- Order independence with friend-visibility: both files declare the SAME final bodies of
-- publish_friend_activity() and current_friend_sessions() (marked shared-block) and both call
-- public.is_mp_suspended(uuid). friend-visibility creates that helper only as a stub returning
-- false when it is missing; this file always installs the real one. No function body is patched.
--
-- NOT enforceable in the database: games are playable without login and Rooms v2 is
-- device-keyed peer-to-peer. A suspended or muted account can still open a game, create or
-- join a room as an anonymous device, and chat inside a room (room chat never touches the DB).
-- mp_suspend therefore limits account-bound multiplayer features only: invitations, following
-- friends into rooms, and seeing friends' room activity.
do $pre$
begin
    if to_regclass('public.friend_activity_sessions') is null then
        raise exception 'reports-sanctions: apply 2026-12-04-friend-activity.sql first (public.friend_activity_sessions is missing)';
    end if;
end
$pre$;

-- ---------------------------------------------------------------------
-- 0. Privileged profile columns (identical to 2026-12-05-profile-privileged-columns.sql)
-- ---------------------------------------------------------------------
-- Same definitions as 2026-04-21-admin-rbac.sql and 2026-12-05-unique-nicknames.sql, so this file
-- works on any database no matter which of those ran.
alter table public.profiles add column if not exists role text default 'user'
    check (role in ('user','admin','super_admin'));
alter table public.profiles add column if not exists banned_at timestamptz;
alter table public.profiles add column if not exists banned_by uuid references auth.users(id) on delete set null;
alter table public.profiles add column if not exists ban_reason text
    check (ban_reason is null or char_length(ban_reason) <= 500);
alter table public.profiles add column if not exists nickname_needs_change boolean not null default false;

create or replace function public.profiles_privileged_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
    if current_user not in ('authenticated', 'anon') then return new; end if;
    if tg_op = 'INSERT' then
        new.role := 'user';
        new.banned_at := null; new.banned_by := null; new.ban_reason := null;
        new.nickname_needs_change := false;
        new.created_at := now();
        return new;
    end if;
    new.role := old.role;
    new.banned_at := old.banned_at; new.banned_by := old.banned_by; new.ban_reason := old.ban_reason;
    new.nickname_needs_change := old.nickname_needs_change;
    new.created_at := old.created_at;
    if old.profile_complete and not new.profile_complete then new.profile_complete := true; end if;
    return new;
end;
$$;
revoke all on function public.profiles_privileged_guard() from public, anon, authenticated, service_role;
drop trigger if exists aa_profile_privileged_guard on public.profiles;
create trigger aa_profile_privileged_guard before insert or update on public.profiles
    for each row execute function public.profiles_privileged_guard();

-- Defence in depth: the updated row must still be the caller's own.
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update
    using (auth.uid() = id) with check (auth.uid() = id);

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists public.player_reports (
    id          bigint generated always as identity primary key,
    reporter_id uuid not null references auth.users(id) on delete cascade,
    target_id   uuid not null references auth.users(id) on delete cascade,
    reason      text not null check (reason in ('abuse','unsporting','cheating','name')),
    note        text check (note is null or char_length(note) <= 300),
    context     jsonb not null default '{}'::jsonb check (jsonb_typeof(context) = 'object' and length(context::text) <= 1000),
    evidence    jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence) = 'array' and length(evidence::text) <= 60000),
    status      text not null default 'open' check (status in ('open','actioned','dismissed')),
    handled_by  uuid references auth.users(id) on delete set null,
    handled_at  timestamptz,
    created_at  timestamptz not null default now(),
    constraint player_reports_not_self check (reporter_id <> target_id)
);
create unique index if not exists player_reports_one_open
    on public.player_reports (reporter_id, target_id) where status = 'open';
create index if not exists player_reports_status_target_idx
    on public.player_reports (status, target_id, created_at desc);
create index if not exists player_reports_reporter_time_idx
    on public.player_reports (reporter_id, created_at desc);
create index if not exists player_reports_evidence_purge_idx
    on public.player_reports (handled_at) where handled_at is not null and evidence <> '[]'::jsonb;
alter table public.player_reports enable row level security;
revoke all on public.player_reports from public, anon, authenticated, service_role;

create table if not exists public.player_sanctions (
    id              bigint generated always as identity primary key,
    target_id       uuid not null references auth.users(id) on delete cascade,
    kind            text not null check (kind in ('warning','chat_mute','mp_suspend','ban','rename')),
    reason          text not null check (char_length(reason) between 1 and 300),
    starts_at       timestamptz not null default now(),
    ends_at         timestamptz,
    issued_by       uuid references auth.users(id) on delete set null,
    report_id       bigint references public.player_reports(id) on delete set null,
    acknowledged_at timestamptz,
    lifted_at       timestamptz,
    lifted_by       uuid references auth.users(id) on delete set null,
    created_at      timestamptz not null default now(),
    constraint player_sanctions_timed check (
        (kind in ('chat_mute','mp_suspend') and ends_at is not null and ends_at > starts_at)
        or (kind not in ('chat_mute','mp_suspend') and ends_at is null))
);
-- rename sanctions: true when this sanction is the one that raised profiles.nickname_needs_change
-- (false = the flag was already set by something else, e.g. the duplicate-rename migration step).
alter table public.player_sanctions add column if not exists owns_rename_flag boolean;
create index if not exists player_sanctions_target_idx on public.player_sanctions (target_id, created_at desc);
create index if not exists player_sanctions_active_idx
    on public.player_sanctions (target_id, kind) where lifted_at is null;
alter table public.player_sanctions enable row level security;
revoke all on public.player_sanctions from public, anon, authenticated, service_role;

create table if not exists public.moderation_audit (
    id          bigint generated always as identity primary key,
    admin_id    uuid references auth.users(id) on delete set null,
    action      text not null check (char_length(action) <= 40),
    target_id   uuid references auth.users(id) on delete set null,
    sanction_id bigint,
    report_ids  bigint[] not null default '{}',
    detail      jsonb not null default '{}'::jsonb,
    created_at  timestamptz not null default now()
);
create index if not exists moderation_audit_time_idx on public.moderation_audit (created_at desc);
alter table public.moderation_audit enable row level security;
revoke all on public.moderation_audit from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Internal helpers (never granted to clients)
-- ---------------------------------------------------------------------
create or replace function public.has_active_sanction(p_user uuid, p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.player_sanctions s
        where s.target_id = p_user and s.kind = p_kind and s.lifted_at is null
          and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now()));
$$;
revoke all on function public.has_active_sanction(uuid,text) from public, anon, authenticated, service_role;

create or replace function public.is_mp_suspended(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select public.has_active_sanction(p_user, 'mp_suspend');
$$;
revoke all on function public.is_mp_suspended(uuid) from public, anon, authenticated, service_role;

-- True when either of the two accounts blocked the other. Not callable by clients:
-- it would let a user probe whether somebody blocked them.
create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
    select a is not null and b is not null and exists (
        select 1 from public.friendships f
        where f.user_a = least(a, b) and f.user_b = greatest(a, b) and f.status = 'blocked');
$$;
revoke all on function public.is_blocked_between(uuid,uuid) from public, anon, authenticated, service_role;

-- Sets/clears profiles.nickname_needs_change for one account. The nickname trigger only honours a
-- flag change from a non-super, non-operator session when this transaction announced it through
-- lp.mod_rename_flag (a client cannot call set_config through the API). Returns true only when the
-- stored value really changed (re-read after the update), false when nothing changed.
create or replace function public._mod_set_rename_flag(p_user uuid, p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
    cur boolean;
begin
    select p.nickname_needs_change into cur from public.profiles p where p.id = p_user for update;
    if not found or cur is not distinct from p_on then return false; end if;
    perform set_config('lp.mod_rename_flag', txid_current()::text || ':' || p_user::text, true);
    update public.profiles set nickname_needs_change = p_on where id = p_user;
    perform set_config('lp.mod_rename_flag', '', true);
    select p.nickname_needs_change into cur from public.profiles p where p.id = p_user;
    return cur is not distinct from p_on;
end;
$$;
revoke all on function public._mod_set_rename_flag(uuid,boolean) from public, anon, authenticated, service_role;

-- Strips control, bidi and zero-width characters (keeps tab and newline) and cuts to p_max chars.
create or replace function public._mod_clean_text(p text, p_max int)
returns text language sql immutable set search_path = '' as $$
    select left(regexp_replace(p, '[\u0001-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]', '', 'g'), p_max);
$$;
revoke all on function public._mod_clean_text(text,int) from public, anon, authenticated, service_role;

-- Drops the OLDEST items until the evidence array fits the column check (never fails the caller).
create or replace function public._mod_fit_evidence(p_ev jsonb, p_max int default 50000)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare ev jsonb := coalesce(p_ev, '[]'::jsonb);
begin
    if jsonb_typeof(ev) <> 'array' then return '[]'::jsonb; end if;
    while jsonb_array_length(ev) > 0 and length(ev::text) > p_max loop
        ev := ev - 0;
    end loop;
    return ev;
end;
$$;
revoke all on function public._mod_fit_evidence(jsonb,int) from public, anon, authenticated, service_role;

-- Evidence is kept 90 days after a report is handled, then blanked (the report row stays so
-- counts and the audit trail remain). Bounded batch, no pg_cron.
create or replace function public._mod_purge_evidence()
returns void language sql security definer set search_path = '' as $$
    update public.player_reports set evidence = '[]'::jsonb
    where id in (
        select r.id from public.player_reports r
        where r.handled_at is not null and r.handled_at < now() - interval '90 days'
          and r.evidence <> '[]'::jsonb
        order by r.handled_at limit 200 for update skip locked);
$$;
revoke all on function public._mod_purge_evidence() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Enforcement triggers
-- ---------------------------------------------------------------------
create or replace function public.chat_mute_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if public.has_active_sanction(new.from_id, 'chat_mute') then
        raise exception using errcode = 'P0010', message = 'chat_muted';
    end if;
    return new;
end;
$$;
revoke all on function public.chat_mute_guard() from public, anon, authenticated, service_role;
drop trigger if exists zz_chat_mute_guard on public.direct_messages;
create trigger zz_chat_mute_guard before insert on public.direct_messages
    for each row execute function public.chat_mute_guard();
drop trigger if exists zz_chat_mute_guard on public.chat_messages;
create trigger zz_chat_mute_guard before insert on public.chat_messages
    for each row execute function public.chat_mute_guard();

create or replace function public.game_invite_moderation_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if public.has_active_sanction(new.from_id, 'mp_suspend') then
        raise exception using errcode = 'P0011', message = 'mp_suspended';
    end if;
    if public.is_blocked_between(new.from_id, new.to_id) then
        raise exception using errcode = 'P0004', message = 'blocked';
    end if;
    return new;
end;
$$;
revoke all on function public.game_invite_moderation_guard() from public, anon, authenticated, service_role;
drop trigger if exists zz_game_invite_moderation_guard on public.game_invites;
create trigger zz_game_invite_moderation_guard before insert on public.game_invites
    for each row execute function public.game_invite_moderation_guard();

-- Friend activity: publish_friend_activity() and current_friend_sessions() are declared in the friend section
-- above with the same text as 2026-12-05-reports-sanctions.sql; they already call public.is_mp_suspended().

-- ---------------------------------------------------------------------
-- 4. Player-facing RPCs
-- ---------------------------------------------------------------------
create or replace function public.submit_player_report(
    p_target  uuid,
    p_reason  text,
    p_note    text  default null,
    p_context jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    note_clean text := nullif(btrim(public._mod_clean_text(p_note, 1000)), '');
    ctx jsonb := '{}'::jsonb;
    k text;
    v jsonb;
    conv uuid;
    tid uuid;
    ev jsonb := '[]'::jsonb;
    old_ev jsonb;
    merged jsonb;
    item jsonb;
    existing_id bigint;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if not public.is_active() then return jsonb_build_object('ok', false, 'error', 'blocked'); end if;
    if p_target is null or p_target = me then return jsonb_build_object('ok', false, 'error', 'self'); end if;
    if p_reason is null or p_reason not in ('abuse','unsporting','cheating','name') then
        return jsonb_build_object('ok', false, 'error', 'invalid_reason');
    end if;
    if note_clean is not null and char_length(note_clean) > 300 then
        return jsonb_build_object('ok', false, 'error', 'note_too_long');
    end if;
    -- Only accounts with a finished profile can be reported.
    if not exists (select 1 from public.profiles p where p.id = p_target and p.profile_complete) then
        return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    -- Serialize this reporter's submissions so the rolling quota cannot be raced.
    perform 1 from public.profiles where id = me for no key update;

    -- Whitelisted context keys, short id-like strings only.
    if jsonb_typeof(p_context) = 'object' then
        foreach k in array array['game','room','conversation_id','source'] loop
            v := p_context -> k;
            if v is not null and jsonb_typeof(v) = 'string'
               and (v #>> '{}') collate "C" ~ '^[A-Za-z0-9_-]{1,64}$' then
                ctx := ctx || jsonb_build_object(k, v #>> '{}');
            end if;
        end loop;
    end if;

    -- Evidence, copied here from the message tables. A name report needs no chat log.
    if p_reason <> 'name' then
        if (ctx ->> 'conversation_id') is not null and (ctx ->> 'conversation_id') collate "C"
               ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
            conv := (ctx ->> 'conversation_id')::uuid;
            -- Group chat: the reporter must be a member; the target a member or a past sender.
            if exists (select 1 from public.chat_members m where m.room_id = conv and m.user_id = me)
               and (exists (select 1 from public.chat_members m where m.room_id = conv and m.user_id = p_target)
                    or exists (select 1 from public.chat_messages c where c.room_id = conv and c.from_id = p_target)) then
                select coalesce(jsonb_agg(to_jsonb(e) order by e.at, e.id), '[]'::jsonb) into ev
                from (select m.id, 'group'::text as kind, m.from_id as "from",
                             public._mod_clean_text(coalesce(m.body, ''), 300) as body, m.created_at as at,
                             (m.deleted_at is not null) as deleted, public._mod_clean_text(m.attachment_url, 300) as att
                      from public.chat_messages m where m.room_id = conv
                      order by m.created_at desc, m.id desc limit 20) e;
            end if;
        end if;
        if jsonb_array_length(ev) = 0 then
            tid := md5(least(me, p_target)::text || '_' || greatest(me, p_target)::text)::uuid;
            select coalesce(jsonb_agg(to_jsonb(e) order by e.at, e.id), '[]'::jsonb) into ev
            from (select m.id, 'dm'::text as kind, m.from_id as "from",
                         public._mod_clean_text(coalesce(m.body, ''), 300) as body, m.created_at as at,
                         (m.deleted_at is not null) as deleted, public._mod_clean_text(m.attachment_url, 300) as att
                  from public.direct_messages m where m.thread_id = tid
                  order by m.created_at desc, m.id desc limit 20) e;
        end if;
        ev := public._mod_fit_evidence(ev);
    end if;

    -- One open report per (reporter, target): a repeat refreshes it and costs no quota.
    -- The FIRST non-empty evidence snapshot is kept; later snapshots only append messages not seen yet.
    select r.id, r.evidence into existing_id, old_ev from public.player_reports r
        where r.reporter_id = me and r.target_id = p_target and r.status = 'open' for update;
    if found then
        if jsonb_array_length(old_ev) = 0 then
            merged := ev;
        else
            merged := old_ev;
            for item in select t.e from jsonb_array_elements(ev) with ordinality as t(e, i) order by t.i loop
                if jsonb_array_length(merged) < 60
                   and not exists (select 1 from jsonb_array_elements(merged) m
                                    where m ->> 'id' = item ->> 'id' and m ->> 'kind' = item ->> 'kind')
                   and length((merged || jsonb_build_array(item))::text) <= 50000 then
                    merged := merged || jsonb_build_array(item);
                end if;
            end loop;
        end if;
        update public.player_reports
           set reason = p_reason, note = note_clean, context = ctx, evidence = merged
         where id = existing_id;
        return jsonb_build_object('ok', true, 'updated', true);
    end if;

    if (select count(*) from public.player_reports r
         where r.reporter_id = me and r.created_at > now() - interval '24 hours') >= 5 then
        return jsonb_build_object('ok', false, 'error', 'rate_limited');
    end if;

    insert into public.player_reports (reporter_id, target_id, reason, note, context, evidence)
        values (me, p_target, p_reason, note_clean, ctx, ev);

    if random() < 0.02 then perform public._mod_purge_evidence(); end if;
    return jsonb_build_object('ok', true, 'updated', false);
end;
$$;
revoke all on function public.submit_player_report(uuid,text,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.submit_player_report(uuid,text,text,jsonb) to authenticated;

-- Active restrictions plus warnings/rename notices not yet acknowledged.
create or replace function public.my_sanctions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    act jsonb;
    notices jsonb;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'reason', s.reason,
               'starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.created_at desc), '[]'::jsonb)
      into act
      from public.player_sanctions s
     where s.target_id = me and s.kind in ('chat_mute','mp_suspend','ban') and s.lifted_at is null
       and s.starts_at <= now() and (s.ends_at is null or s.ends_at > now());
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'reason', s.reason,
               'created_at', s.created_at) order by s.created_at desc), '[]'::jsonb)
      into notices
      from public.player_sanctions s
     where s.target_id = me and s.kind in ('warning','rename') and s.lifted_at is null
       and s.acknowledged_at is null;
    return jsonb_build_object('ok', true, 'active', act, 'notices', notices);
end;
$$;
revoke all on function public.my_sanctions() from public, anon, authenticated, service_role;
grant execute on function public.my_sanctions() to authenticated;

create or replace function public.acknowledge_sanction(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    update public.player_sanctions set acknowledged_at = now()
     where id = p_id and target_id = me and kind in ('warning','rename') and acknowledged_at is null;
    return jsonb_build_object('ok', true, 'acknowledged', found);
end;
$$;
revoke all on function public.acknowledge_sanction(bigint) from public, anon, authenticated, service_role;
grant execute on function public.acknowledge_sanction(bigint) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Operator RPCs (is_admin() gated)
-- ---------------------------------------------------------------------
create or replace function public.ops_report_queue(p_status text default 'open', p_limit int default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    st  text := coalesce(p_status, 'open');
    lim int  := greatest(1, least(coalesce(p_limit, 50), 100));
    result jsonb;
begin
    if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    if st not in ('open','actioned','dismissed') then raise exception 'bad_status' using errcode = '22023'; end if;
    perform public._mod_purge_evidence();

    with r as (
        select x.id, x.reporter_id, x.target_id, x.reason, x.note, x.context, x.evidence, x.created_at
        from public.player_reports x where x.status = st
    ),
    g as (
        select r.target_id, count(*)::int as report_count, count(distinct r.reporter_id)::int as reporters,
               max(r.created_at) as latest_at, array_agg(r.id order by r.id desc) as ids
        from r group by r.target_id
        order by count(distinct r.reporter_id) desc, max(r.created_at) desc
        limit lim
    ),
    rs as (
        select r.target_id, r.reason, count(*)::int as c
        from r join g on g.target_id = r.target_id group by r.target_id, r.reason
    ),
    rsj as (select rs.target_id, jsonb_object_agg(rs.reason, rs.c) as reasons from rs group by rs.target_id),
    ln as (
        select distinct on (r.target_id) r.target_id, r.note
        from r join g on g.target_id = r.target_id where r.note is not null
        order by r.target_id, r.created_at desc
    ),
    rk as (
        select r.id, r.reporter_id, r.target_id, r.reason, r.note, r.context, r.evidence, r.created_at,
               row_number() over (partition by r.target_id order by r.created_at desc) as rn
        from r join g on g.target_id = r.target_id
    ),
    ev as (
        select rk.target_id,
               jsonb_agg(jsonb_build_object('id', rk.id, 'at', rk.created_at, 'reason', rk.reason,
                   'note', rk.note, 'context', rk.context, 'evidence', rk.evidence,
                   'reporter', jsonb_build_object('id', rk.reporter_id, 'nickname', pr.nickname,
                                                  'battle_tag', pr.battle_tag))
                   order by rk.created_at desc) as items
        from rk left join public.profiles pr on pr.id = rk.reporter_id
        where rk.rn <= 5 group by rk.target_id
    ),
    sk0 as (
        select s.id, s.target_id, s.kind, s.reason, s.starts_at, s.ends_at, s.lifted_at, s.created_at,
               row_number() over (partition by s.target_id order by s.created_at desc) as rn
        from public.player_sanctions s join g on g.target_id = s.target_id
    ),
    sk as (
        select sk0.target_id,
               jsonb_agg(jsonb_build_object('id', sk0.id, 'kind', sk0.kind, 'reason', sk0.reason,
                   'starts_at', sk0.starts_at, 'ends_at', sk0.ends_at, 'lifted_at', sk0.lifted_at,
                   'created_at', sk0.created_at) order by sk0.created_at desc) as items
        from sk0 where sk0.rn <= 10 group by sk0.target_id
    ),
    act as (
        select s.target_id, jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'ends_at', s.ends_at)) as items
        from public.player_sanctions s join g on g.target_id = s.target_id
        where s.lifted_at is null and s.kind in ('chat_mute','mp_suspend')
          and s.starts_at <= now() and s.ends_at > now()
        group by s.target_id
    )
    select jsonb_build_object(
        'ok', true,
        'status', st,
        'counts', (select coalesce(jsonb_object_agg(c.status, c.n), '{}'::jsonb)
                   from (select x.status, count(distinct x.target_id)::int as n
                         from public.player_reports x group by x.status) c),
        'rows', coalesce((
            select jsonb_agg(jsonb_build_object(
                'target_id', g.target_id, 'nickname', p.nickname, 'battle_tag', p.battle_tag,
                'role', p.role, 'banned_at', p.banned_at,
                'report_count', g.report_count, 'reporters', g.reporters,
                'reasons', coalesce(rsj.reasons, '{}'::jsonb), 'latest_note', ln.note,
                'latest_at', g.latest_at, 'report_ids', to_jsonb(g.ids),
                'reports', coalesce(ev.items, '[]'::jsonb),
                'sanctions', coalesce(sk.items, '[]'::jsonb),
                'active', coalesce(act.items, '[]'::jsonb))
                order by g.reporters desc, g.latest_at desc)
            from g
            left join public.profiles p on p.id = g.target_id
            left join rsj on rsj.target_id = g.target_id
            left join ln  on ln.target_id  = g.target_id
            left join ev  on ev.target_id  = g.target_id
            left join sk  on sk.target_id  = g.target_id
            left join act on act.target_id = g.target_id), '[]'::jsonb),
        'audit', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', a.id, 'at', a.created_at, 'action', a.action, 'admin', pa.nickname,
                'target_id', a.target_id, 'target', pt.nickname, 'detail', a.detail,
                'report_ids', to_jsonb(a.report_ids)) order by a.created_at desc, a.id desc)
            from (select x.* from public.moderation_audit x order by x.created_at desc, x.id desc limit 20) a
            left join public.profiles pa on pa.id = a.admin_id
            left join public.profiles pt on pt.id = a.target_id), '[]'::jsonb)
    ) into result;
    return result;
end;
$$;
revoke all on function public.ops_report_queue(text,int) from public, anon, authenticated, service_role;
grant execute on function public.ops_report_queue(text,int) to authenticated;

create or replace function public.ops_apply_sanction(
    p_target     uuid,
    p_kind       text,
    p_reason     text,
    p_hours      int      default null,
    p_report_ids bigint[] default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    reason_clean text := btrim(coalesce(p_reason, ''));
    target_role text;
    hrs int;
    ends timestamptz;
    sid bigint;
    marked int := 0;
    flag boolean := null;
    first_report bigint;
begin
    if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    if p_kind is null or p_kind not in ('warning','chat_mute','mp_suspend','ban','rename') then
        return jsonb_build_object('ok', false, 'error', 'bad_kind');
    end if;
    if char_length(reason_clean) not between 1 and 300 then
        return jsonb_build_object('ok', false, 'error', 'bad_reason');
    end if;
    if p_target is null or p_target = me then return jsonb_build_object('ok', false, 'error', 'cannot_target_self'); end if;
    select role into target_role from public.profiles where id = p_target;
    if not found then return jsonb_build_object('ok', false, 'error', 'target_not_found'); end if;
    if target_role in ('admin','super_admin') and not public.is_super_admin() then
        return jsonb_build_object('ok', false, 'error', 'target_is_admin');
    end if;

    if p_kind in ('chat_mute','mp_suspend') then
        hrs := least(greatest(coalesce(p_hours, case p_kind when 'chat_mute' then 24 else 168 end), 1), 24 * 90);
        ends := now() + make_interval(hours => hrs);
    end if;

    p_report_ids := coalesce(p_report_ids, '{}');
    select min(r.id) into first_report from public.player_reports r
        where r.id = any(p_report_ids) and r.target_id = p_target;

    -- rename: flag first, so the sanction records whether it owns the flag. flag is true only when the
    -- stored value really changed; a flag that was already set belongs to someone else.
    if p_kind = 'rename' then
        flag := public._mod_set_rename_flag(p_target, true);
    end if;

    insert into public.player_sanctions (target_id, kind, reason, ends_at, issued_by, report_id, owns_rename_flag)
        values (p_target, p_kind, reason_clean, ends, me, first_report,
                case when p_kind = 'rename' then coalesce(flag, false) end) returning id into sid;

    if p_kind = 'ban' then
        update public.profiles set banned_at = now(), banned_by = me, ban_reason = left(reason_clean, 500)
         where id = p_target;
    elsif p_kind = 'mp_suspend' then
        -- Revoke the room handles friends may already hold (the read side hides them as well).
        update public.friend_activity_sessions set game_id = null, room_code = null, room_fp = null,
            activity_id = gen_random_uuid(), updated_at = statement_timestamp()
         where user_id = p_target;
    end if;

    update public.player_reports
       set status = 'actioned', handled_by = me, handled_at = now()
     where id = any(p_report_ids) and target_id = p_target and status = 'open';
    get diagnostics marked = row_count;

    insert into public.moderation_audit (admin_id, action, target_id, sanction_id, report_ids, detail)
        values (me, 'sanction_' || p_kind, p_target, sid, p_report_ids,
                jsonb_build_object('reason', reason_clean, 'hours', hrs, 'ends_at', ends,
                                   'rename_flag_set', flag, 'reports_marked', marked));
    return jsonb_build_object('ok', true, 'sanction_id', sid, 'reports_marked', marked,
                              'ends_at', ends, 'rename_flag_set', flag);
end;
$$;
revoke all on function public.ops_apply_sanction(uuid,text,text,int,bigint[]) from public, anon, authenticated, service_role;
grant execute on function public.ops_apply_sanction(uuid,text,text,int,bigint[]) to authenticated;

create or replace function public.ops_dismiss_reports(p_report_ids bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    done bigint[];
begin
    if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    with u as (
        update public.player_reports set status = 'dismissed', handled_by = me, handled_at = now()
         where id = any(coalesce(p_report_ids, '{}')) and status = 'open' returning id, target_id)
    select array_agg(id) into done from u;
    done := coalesce(done, '{}');
    if cardinality(done) > 0 then
        insert into public.moderation_audit (admin_id, action, target_id, report_ids, detail)
            select me, 'dismiss', r.target_id, array_agg(r.id), '{}'::jsonb
            from public.player_reports r where r.id = any(done) group by r.target_id;
    end if;
    return jsonb_build_object('ok', true, 'dismissed', cardinality(done));
end;
$$;
revoke all on function public.ops_dismiss_reports(bigint[]) from public, anon, authenticated, service_role;
grant execute on function public.ops_dismiss_reports(bigint[]) to authenticated;

create or replace function public.ops_lift_sanction(p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    s public.player_sanctions%rowtype;
    flag boolean := null;
    heir bigint;
begin
    if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
    select * into s from public.player_sanctions where id = p_id for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
    if s.lifted_at is not null then return jsonb_build_object('ok', false, 'error', 'already_lifted'); end if;
    update public.player_sanctions set lifted_at = now(), lifted_by = me where id = p_id;
    if s.kind = 'ban' and not exists (select 1 from public.player_sanctions o
            where o.target_id = s.target_id and o.kind = 'ban' and o.lifted_at is null and o.id <> p_id) then
        update public.profiles set banned_at = null, banned_by = null, ban_reason = null where id = s.target_id;
    elsif s.kind = 'rename' then
        flag := false;
        if coalesce(s.owns_rename_flag, false) then
            -- Hand the flag to another still-active rename sanction instead of clearing it.
            select o.id into heir from public.player_sanctions o
             where o.target_id = s.target_id and o.kind = 'rename' and o.lifted_at is null and o.id <> p_id
             order by o.id limit 1;
            if heir is not null then
                update public.player_sanctions set owns_rename_flag = true where id = heir;
            else
                flag := public._mod_set_rename_flag(s.target_id, false);
            end if;
        end if;
    end if;
    insert into public.moderation_audit (admin_id, action, target_id, sanction_id, detail)
        values (me, 'lift_' || s.kind, s.target_id, p_id, case when s.kind = 'rename' then jsonb_build_object('rename_flag_cleared', flag, 'owned', coalesce(s.owns_rename_flag, false)) else '{}'::jsonb end);
    return jsonb_build_object('ok', true, 'rename_flag_cleared', flag);
end;
$$;
revoke all on function public.ops_lift_sanction(bigint) from public, anon, authenticated, service_role;
grant execute on function public.ops_lift_sanction(bigint) to authenticated;

-- Audit rows are written only by the admin RPCs; clients must not call the logger directly.
do $$ begin
    if to_regprocedure('public._admin_log(text,uuid,jsonb)') is not null then
        revoke execute on function public._admin_log(text,uuid,jsonb) from public, anon, authenticated;
    end if;
end $$;

-- ============================================================
-- 20. Profile column privacy (2026-12-06)
-- See supabase/migrations/2026-12-06-profile-column-privacy.sql
-- ============================================================
-- anon / authenticated may SELECT only the public profiles columns; own row via get_my_profile();
-- presence (status, last seen) lives in the private profile_presence table so no profiles row is written
-- by a heartbeat; read receipts are ignored server-side while hidden; send_game_invite no longer reveals a
-- hidden recipient. Never select('*') from profiles.

-- Fail early, with a message, on a database that is missing the 2026-12-05 pieces this relies on.
do $$
begin
    if to_regclass('public.profiles') is null
       or to_regprocedure('public.send_game_invite(uuid,text,text)') is null
       or to_regprocedure('public.is_admin()') is null
       or to_regprocedure('public.is_active()') is null
       or to_regprocedure('public.profiles_privileged_guard()') is null
       or to_regprocedure('public.publish_friend_activity(uuid,bigint,text,text,text,boolean)') is null
       or to_regprocedure('public.current_friend_sessions(uuid)') is null
       or to_regclass('public.friend_activity_sessions') is null then
        raise exception 'profile-column-privacy: apply the 2026-12-05 migrations first';
    end if;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 1. Private presence table: the only place presence writes. RLS on, no grants to any API role (the
--    definer functions below run as the owner), so nobody can read it, count it or time it.
-- ---------------------------------------------------------------------------------------------
create table if not exists public.profile_presence (
    user_id      uuid primary key references public.profiles(id) on delete cascade,
    manual_status text not null default 'online' check (manual_status in ('online','dnd','offline')),
    last_seen_at timestamptz
);
alter table public.profile_presence enable row level security;
revoke all on public.profile_presence from public, anon, authenticated, service_role;

-- Backfill from the old columns; a re-run never overwrites a status that was changed since.
insert into public.profile_presence(user_id, manual_status, last_seen_at)
select p.id, coalesce(p.manual_status,'online'), p.last_seen_at from public.profiles p
on conflict (user_id) do nothing;

comment on column public.profiles.manual_status is
    'DEAD since 2026-12-06: never written, never read. Source of truth is public.profile_presence.manual_status (private).';
comment on column public.profiles.last_seen_at is
    'DEAD since 2026-12-06: no longer updated. Source of truth is public.profile_presence.last_seen_at (private).';

-- ---------------------------------------------------------------------------------------------
-- 2. Writers. Neither touches public.profiles.
-- ---------------------------------------------------------------------------------------------
-- Heartbeat: stamp last-seen, a no-op while the member appears offline.
create or replace function public.presence_heartbeat()
returns void language sql security definer set search_path = '' as $$
    insert into public.profile_presence(user_id, last_seen_at)
    select p.id, now() from public.profiles p where p.id = (select auth.uid())
    on conflict (user_id) do update set last_seen_at = now()
        where public.profile_presence.manual_status <> 'offline';
$$;
revoke all on function public.presence_heartbeat() from public, anon, authenticated, service_role;
grant execute on function public.presence_heartbeat() to authenticated;

create or replace function public.set_manual_status(p_status text)
returns text language plpgsql security definer set search_path = '' as $$
begin
    if p_status is null or p_status not in ('online','dnd','offline') then
        raise exception 'bad_status';
    end if;
    insert into public.profile_presence(user_id)
        select p.id from public.profiles p where p.id = (select auth.uid())
        on conflict (user_id) do nothing;
    update public.profile_presence
       set manual_status = p_status, last_seen_at = now()
     where user_id = (select auth.uid());
    return p_status;
end;
$$;
revoke all on function public.set_manual_status(text) from public, anon, authenticated, service_role;
grant execute on function public.set_manual_status(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Triggers that followed profiles.manual_status now follow profile_presence. The ban trigger stays on
--    profiles (banned_at only).
-- ---------------------------------------------------------------------------------------------
drop trigger if exists mask_friend_activity_dnd on public.profiles;
drop trigger if exists hide_friend_activity on public.profiles;
create trigger hide_friend_activity after update of banned_at on public.profiles for each row
    when (new.banned_at is not null and old.banned_at is null)
    execute function public.hide_friend_activity();

-- Switching to do-not-disturb revokes existing room handles on every device at once (the account stays online).
create or replace function public.mask_friend_activity_dnd_presence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    update public.friend_activity_sessions set game_id=null, room_code=null, room_fp=null,
        activity_id=gen_random_uuid(), updated_at=statement_timestamp()
    where user_id=new.user_id;
    return new;
end;
$$;
revoke all on function public.mask_friend_activity_dnd_presence() from public, anon, authenticated, service_role;
drop trigger if exists mask_friend_activity_dnd on public.profile_presence;
create trigger mask_friend_activity_dnd after update of manual_status on public.profile_presence for each row
    when (new.manual_status='dnd' and old.manual_status is distinct from new.manual_status)
    execute function public.mask_friend_activity_dnd_presence();

-- Going invisible revokes existing room handles at once, including from other devices.
create or replace function public.hide_friend_activity_presence()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    update public.friend_activity_sessions set is_online=false, game_id=null, room_code=null, room_fp=null,
        activity_id=gen_random_uuid(), online_since=null, last_online_at=null, updated_at=statement_timestamp()
    where user_id=new.user_id;
    return new;
end;
$$;
revoke all on function public.hide_friend_activity_presence() from public, anon, authenticated, service_role;
drop trigger if exists hide_friend_activity on public.profile_presence;
create trigger hide_friend_activity after update of manual_status on public.profile_presence for each row
    when (new.manual_status='offline' and old.manual_status is distinct from new.manual_status)
    execute function public.hide_friend_activity_presence();

drop function if exists public.mask_friend_activity_dnd();

-- ---------------------------------------------------------------------------------------------
-- 4. Readers of the status (same bodies as before except where the status comes from).
-- ---------------------------------------------------------------------------------------------
create or replace function public.publish_friend_activity(
    p_session uuid, p_revision bigint, p_game_id text, p_room_code text, p_room_fp text,
    p_online boolean default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    stamp timestamptz;
    account_status text;
    active boolean := coalesce(p_online, p_game_id is not null);
    previous public.friend_activity_sessions%rowtype;
    episode timestamptz;
    changed boolean;
begin
    if me is null then raise exception 'not_authenticated' using errcode='42501'; end if;
    if p_session is null or p_revision is null or p_revision < 0
       or (p_game_id is not null and p_game_id collate "C" !~ '^[a-z0-9][a-z0-9-]{0,31}$')
       or (p_room_code is null) <> (p_room_fp is null)
       or (p_room_code is not null and (p_game_id is null
           or p_room_code collate "C" !~ '^[2-9A-HJKMNP-TV-Z]{6}$'
           or p_room_fp collate "C" !~ '^[A-Za-z0-9_-]{22}$'))
       or (not active and p_game_id is not null) then
        raise exception 'invalid_activity' using errcode='22023';
    end if;
    -- Serialize writes from this account's tabs, including changes to visibility.
    insert into public.profile_presence(user_id)
        select p.id from public.profiles p where p.id = me and p.banned_at is null and p.profile_complete
        on conflict (user_id) do nothing;
    select pp.manual_status into account_status from public.profile_presence pp
        join public.profiles p on p.id = pp.user_id
       where pp.user_id = me and p.banned_at is null and p.profile_complete for no key update of pp;
    if not found then return; end if;
    stamp := clock_timestamp();
    if account_status = 'offline' then active := false; end if;
    -- Do-not-disturb or a multiplayer suspension: friends may see the status, never the game or room,
    -- even from an old client or a stale tab. Nothing is stored for such an account.
    if account_status = 'dnd' or public.is_mp_suspended(me) then
        p_game_id := null; p_room_code := null; p_room_fp := null;
    end if;
    if not active then p_game_id := null; p_room_code := null; p_room_fp := null; end if;

    select * into previous from public.friend_activity_sessions where user_id=me and session_id=p_session;
    if found and previous.revision >= p_revision then return; end if;
    if previous.user_id is null then
        -- Keep withdrawal revisions briefly so an earlier write arriving late cannot re-publish a room.
        delete from public.friend_activity_sessions s where (s.user_id,s.session_id) in
            (select old.user_id,old.session_id from public.friend_activity_sessions old
              where old.updated_at < stamp - interval '10 minutes' order by old.updated_at
              limit 128 for update skip locked);
        if (select count(*) from public.friend_activity_sessions where user_id=me) >= 64 then
            delete from public.friend_activity_sessions where user_id=me and session_id=(
                select s.session_id from public.friend_activity_sessions s where s.user_id=me
                order by s.is_online, s.updated_at, s.session_id limit 1);
        end if;
    end if;
    if active then
        -- Retain the login epoch through a short navigation gap and across multiple devices.
        select s.online_since into episode from public.friend_activity_sessions s
        where s.user_id=me and s.last_online_at > stamp - interval '75 seconds'
        order by s.last_online_at desc limit 1;
        episode := coalesce(episode,stamp);
    end if;
    changed := previous.user_id is null or previous.updated_at <= stamp - interval '75 seconds'
        or (previous.is_online,previous.game_id,previous.room_code,previous.room_fp)
            is distinct from (active,p_game_id,p_room_code,p_room_fp);
    insert into public.friend_activity_sessions(user_id,session_id,revision,is_online,game_id,room_code,room_fp,
        activity_id,online_since,last_online_at,changed_at,updated_at)
    values(me,p_session,p_revision,active,p_game_id,p_room_code,p_room_fp,
        case when changed then gen_random_uuid() else previous.activity_id end,
        case when active then episode else previous.online_since end,
        case when active then stamp else previous.last_online_at end,
        case when changed then stamp else previous.changed_at end,stamp)
    on conflict(user_id,session_id) do update set revision=excluded.revision,is_online=excluded.is_online,
        game_id=excluded.game_id,room_code=excluded.room_code,room_fp=excluded.room_fp,activity_id=excluded.activity_id,
        online_since=excluded.online_since,last_online_at=excluded.last_online_at,
        changed_at=excluded.changed_at,updated_at=excluded.updated_at;
end;
$$;
revoke all on function public.publish_friend_activity(uuid,bigint,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.publish_friend_activity(uuid,bigint,text,text,text,boolean) to authenticated;

create or replace function public.current_friend_sessions(p_target uuid)
returns table(friend_id uuid,game_id text,status text,activity_id uuid,online_since timestamptz,room_code text,room_fp text)
language sql stable security definer set search_path='' as $$
    select p.id,
           case when v.visible then s.game_id end,
           coalesce(pp.manual_status,'online'),s.activity_id,s.online_since,
           case when v.visible then s.room_code end,
           case when v.visible then s.room_fp end
    from public.friendships f
    join public.profiles p on p.id=case when f.user_a=auth.uid() then f.user_b else f.user_a end
    left join public.profile_presence pp on pp.user_id=p.id
    cross join lateral (
        select a.* from public.friend_activity_sessions a where a.user_id=p.id and a.is_online
           and a.updated_at > statement_timestamp()-interval '75 seconds'
        order by (a.game_id is not null) desc,a.changed_at desc,a.session_id limit 1
    ) s
    cross join lateral (
        select coalesce(pp.manual_status,'online')='online' and not public.is_mp_suspended(p.id) as visible
    ) v
    where auth.uid() in (f.user_a,f.user_b) and f.status='accepted' and public.is_active()
      and not public.is_mp_suspended(auth.uid())
      and (p_target is null or p_target=p.id) and p.profile_complete and p.banned_at is null
      and coalesce(pp.manual_status,'online') <> 'offline';
$$;
revoke all on function public.current_friend_sessions(uuid) from public,anon,authenticated,service_role;

create or replace function public.admin_list_users(
    p_query text default '',
    p_limit int  default 50,
    p_offset int default 0
) returns table (
    id uuid,
    nickname text,
    email text,
    avatar_url text,
    role text,
    banned_at timestamptz,
    banned_by uuid,
    ban_reason text,
    profile_complete boolean,
    manual_status text,
    last_seen_at timestamptz,
    created_at timestamptz
)
language plpgsql security definer
set search_path = public
as $$
begin
    if not public.is_admin() then raise exception 'not_admin'; end if;
    return query
        select p.id, p.nickname, p.email, p.avatar_url, p.role,
               p.banned_at, p.banned_by, p.ban_reason,
               p.profile_complete, coalesce(pp.manual_status,'online'), coalesce(pp.last_seen_at, p.last_seen_at),
               p.created_at
        from public.profiles p
        left join public.profile_presence pp on pp.user_id = p.id
        where p_query = '' or
              p.nickname ilike (p_query || '%') or
              p.email    ilike (p_query || '%')
        order by (p.banned_at is not null) desc, p.created_at desc
        limit greatest(1, least(p_limit, 200))
        offset greatest(0, p_offset);
end;
$$;
grant execute on function public.admin_list_users(text, int, int) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 5. Server-side read-mark guard: while the caller appears offline, a read receipt cannot be written.
-- ---------------------------------------------------------------------------------------------
create or replace function public.hidden_read_marks_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
begin
    if me is null then return new; end if;
    if tg_table_name = 'direct_messages' then
        if me is distinct from old.to_id then return new; end if;
        if new.read_at is not distinct from old.read_at then return new; end if;
    elsif tg_table_name = 'chat_members' then
        if me is distinct from old.user_id then return new; end if;
        if new.last_read_at is not distinct from old.last_read_at or new.last_read_at <= old.last_read_at then return new; end if;
    else
        return new;
    end if;
    if exists (select 1 from public.profile_presence pp where pp.user_id = me and pp.manual_status = 'offline') then
        -- Skip the row entirely: no error for the caller, and no new row version either
        -- (a rewritten row would move in the table and tell the other side someone just read it).
        return null;
    end if;
    return new;
end;
$$;
revoke all on function public.hidden_read_marks_guard() from public, anon, authenticated, service_role;
drop trigger if exists zz_hidden_read_marks on public.direct_messages;
create trigger zz_hidden_read_marks before update of read_at on public.direct_messages for each row
    when (new.read_at is distinct from old.read_at)
    execute function public.hidden_read_marks_guard();
drop trigger if exists zz_hidden_read_marks on public.chat_members;
create trigger zz_hidden_read_marks before update of last_read_at on public.chat_members for each row
    when (new.last_read_at is distinct from old.last_read_at)
    execute function public.hidden_read_marks_guard();

-- ---------------------------------------------------------------------------------------------
-- 6. Own-row reader. to_jsonb(p) carries whatever columns exist (consent timestamps are not in
--    schema.sql on every database), so this never breaks on drift. Not for other users, ever.
--    manual_status / last_seen_at come from profile_presence (the profiles columns are dead).
-- ---------------------------------------------------------------------------------------------
create or replace function public.get_my_profile()
returns jsonb language sql stable security definer set search_path = '' as $$
    select (to_jsonb(p) - 'banned_by' - 'ban_reason')
           || jsonb_build_object('manual_status', coalesce(pp.manual_status, 'online'),
                                 'last_seen_at', coalesce(pp.last_seen_at, p.last_seen_at))
      from public.profiles p
      left join public.profile_presence pp on pp.user_id = p.id
     where p.id = (select auth.uid())
$$;
revoke all on function public.get_my_profile() from public, anon, authenticated, service_role;
grant execute on function public.get_my_profile() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 7. Policies that read a private column as the caller
-- ---------------------------------------------------------------------------------------------
drop policy if exists "nickname_changes_select_admin" on public.nickname_changes;
create policy "nickname_changes_select_admin" on public.nickname_changes for select
    using (public.is_admin());

drop policy if exists "invites_insert_from_friend" on public.game_invites;

-- ---------------------------------------------------------------------------------------------
-- 8. Invitations: no recipient-status check any more (see the header). Same body as the live
--    function otherwise.
-- ---------------------------------------------------------------------------------------------
create or replace function public.send_game_invite(p_to_id uuid, p_game_type text, p_game_url text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    destination text;
    pathname text;
    new_id uuid;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if me = p_to_id then raise exception 'self_invite'; end if;
    if not public.is_active() then raise exception 'blocked'; end if;
    if p_game_url is null or char_length(p_game_url) not between 1 and 300
       or p_game_url ~ '[[:space:][:cntrl:]]' or strpos(p_game_url, chr(92)) > 0
       or p_game_type is null or p_game_type collate "C" !~ '^[a-z0-9][a-z0-9-]{0,29}$' then
        raise exception 'invalid_game_url';
    end if;
    destination := regexp_replace(p_game_url, '^https://(www[.])?luckyplz[.]com/', '/');
    pathname := split_part(split_part(destination, '?', 1), '#', 1);
    if not (pathname collate "C" ~ '^/r/[2-9A-HJKMNP-TV-Z]{6}/?$'
        or (p_game_type = 'lobby' and pathname = '/lobby/')
        or pathname = '/games/' || p_game_type || '/') then
        raise exception 'invalid_game_url';
    end if;
    -- The friendship row also serializes concurrent sends from the same pair.
    perform 1 from public.friendships f where f.user_a = least(me,p_to_id)
        and f.user_b = greatest(me,p_to_id) and f.status = 'accepted' for update;
    if not found then raise exception 'not_friends'; end if;
    update public.game_invites set status='cancelled', responded_at=now()
        where from_id = me and to_id = p_to_id and status='pending';
    insert into public.game_invites(from_id,to_id,game_type,game_url)
        values(me,p_to_id,p_game_type,destination) returning id into new_id;
    return new_id;
end;
$$;
revoke all on function public.send_game_invite(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.send_game_invite(uuid,text,text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 9. Realtime must never stream profile rows (it would bypass nothing today; keep it that way).
-- ---------------------------------------------------------------------------------------------
do $$
begin
    if exists (select 1 from pg_publication_tables
                where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles') then
        alter publication supabase_realtime drop table public.profiles;
    end if;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 10. The lock. Revoking the table-level privilege also drops every column grant of that kind, so a
--    re-run starts from a clean slate. service_role (bypassrls) and the table owner are untouched, so
--    every SECURITY DEFINER function keeps full access.
--    INSERT / UPDATE grants are deliberately left alone: the guard trigger and the own-row policies
--    already pin what a client may write, and older clients keep saving.
-- ---------------------------------------------------------------------------------------------
revoke select on public.profiles from public, anon, authenticated;
grant select (id, nickname, battle_tag, avatar_url, bio, profile_complete, created_at, nickname_key)
    on public.profiles to anon, authenticated;

-- ============================================================
-- 21. Security hardening (2026-12-06)
-- See supabase/migrations/2026-12-06-security-hardening.sql
-- ============================================================
-- Column-limited UPDATE on messages/members/rooms, server-owned message timestamps, attachment and avatar URL
-- allow-lists, server-derived profiles.email, no client-made profile_complete, bounded bingo_winners, flood
-- limits, fixed kick/delete RPCs and body-or-attachment CHECK, email-free self-delete audit row, keyed and
-- budgeted lp_stat_ingest (when the ops-stats migration is installed), stricter attachment paths, delete RPCs that
-- refuse while banned/chat-muted, attachment purge queue, chat-attachments listing narrowed to uploader/counterpart/members.


-- ---------------------------------------------------------------------
-- 1. 컬럼 단위 UPDATE · 쓸모없는 직접 DELETE 제거
--    (클라이언트는 direct_messages.read_at, chat_members.last_read_at 만 갱신한다. 삭제·수정은 RPC)
-- ---------------------------------------------------------------------
revoke update on public.direct_messages from anon, authenticated, public;
grant  update (read_at) on public.direct_messages to authenticated;
revoke update on public.chat_messages   from anon, authenticated, public;
revoke update on public.chat_members    from anon, authenticated, public;
grant  update (last_read_at, muted) on public.chat_members to authenticated;
revoke update on public.chat_rooms      from anon, authenticated, public;
grant  update (name, icon_emoji, description) on public.chat_rooms to authenticated;
-- 메시지 하드 삭제는 삭제 RPC(soft delete, 5분 창)만 쓴다. 직접 DELETE 로 증거를 지우지 못하게 한다.
revoke delete on public.direct_messages from anon, authenticated, public;
revoke delete on public.chat_messages   from anon, authenticated, public;

-- 예전 허용 정책은 is_active() 를 우회한다(정책은 OR). is_active() 가 든 direct_messages_insert_if_friends 만 남긴다.
drop policy if exists "dm_insert_from" on public.direct_messages;


-- ---------------------------------------------------------------------
-- 2. 메시지 INSERT 정리 — 시각·읽음 상태는 서버가, 첨부는 우리 스토리지 안의 내 폴더만
--    (SECURITY DEFINER RPC 안에서 넣는 행은 current_user 가 소유자라 영향 없음)
-- ---------------------------------------------------------------------
create or replace function public.msg_insert_normalize()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare pfx text; rest text;
begin
    if current_user in ('authenticated', 'anon') then
        new.created_at := now();
        new.deleted_at := null;
        if tg_table_name = 'direct_messages' then new.read_at := null; end if;
        if tg_table_name = 'chat_messages'   then new.edited_at := null; end if;
        if new.attachment_url is not null then
            -- 첨부 = 이 프로젝트 chat-attachments 안, 보낸 사람 폴더(스토리지 정책이 정한 첫 폴더 = auth.uid()::text)의 파일.
            -- 폴더 뒤 경로는 URL 안전 문자만. 빈 구간·'.'·'..' 구간, 퍼센트 인코딩된 점/슬래시/백슬래시/NUL/% 는 거절한다
            -- (정상 업로드 이름은 lpSocial.js 가 [A-Za-z0-9_-가-힣] + 확장자로 만들어 이런 것을 갖지 않는다).
            pfx := 'https://jkrpxijybuljdxkrbsan.supabase.co/storage/v1/object/public/chat-attachments/'
                   || new.from_id::text || '/';
            if char_length(new.attachment_url) > 800
               or left(new.attachment_url, char_length(pfx)) <> pfx then
                raise exception 'invalid_attachment_url' using errcode = '22023';
            end if;
            rest := substr(new.attachment_url, char_length(pfx) + 1);
            if rest collate "C" !~ '^[A-Za-z0-9._~%+,=@:!$&()*;-]+(/[A-Za-z0-9._~%+,=@:!$&()*;-]+)*$'
               or rest collate "C" ~ '(^|/)[.]{1,2}(/|$)'
               or rest collate "C" ~* '%(2e|2f|5c|00|25)' then
                raise exception 'invalid_attachment_url' using errcode = '22023';
            end if;
            if new.attachment_type is null
               or new.attachment_type collate "C" !~ '^image/(png|jpeg|jpg|gif|webp|heic)$' then
                raise exception 'invalid_attachment_type' using errcode = '22023';
            end if;
        end if;
    end if;
    return new;
end;
$$;
revoke all on function public.msg_insert_normalize() from public, anon, authenticated, service_role;
drop trigger if exists aa_dm_insert_normalize on public.direct_messages;
create trigger aa_dm_insert_normalize before insert on public.direct_messages
    for each row execute function public.msg_insert_normalize();
drop trigger if exists aa_chat_insert_normalize on public.chat_messages;
create trigger aa_chat_insert_normalize before insert on public.chat_messages
    for each row execute function public.msg_insert_normalize();


-- ---------------------------------------------------------------------
-- 3. 연타 제한 — DM·그룹 메시지 분당 40, 반응 분당 60, 방 생성 하루 10 (보내는 사람 기준)
--    auth.uid() 로 판정하므로 definer RPC(create_group_chat · toggle_reaction) 경로도 걸린다.
--    SQL 에디터·service_role(auth.uid() 가 null)은 제외.
-- ---------------------------------------------------------------------
create index if not exists direct_messages_from_time_idx on public.direct_messages (from_id, created_at desc);
create index if not exists chat_messages_from_time_idx   on public.chat_messages   (from_id, created_at desc);
create index if not exists chat_rooms_owner_time_idx     on public.chat_rooms      (owner_id, created_at desc);
create index if not exists message_reactions_user_time_idx on public.message_reactions (user_id, created_at desc);

create or replace function public.flood_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n int;
begin
    if me is null then return new; end if;
    if tg_table_name = 'direct_messages' then
        if new.from_id <> me then return new; end if;
        select count(*) into n from public.direct_messages where from_id = me and created_at > now() - interval '1 minute';
        if n >= 40 then raise exception using errcode = 'P0012', message = 'rate_limited'; end if;
    elsif tg_table_name = 'chat_messages' then
        if new.from_id <> me then return new; end if;
        select count(*) into n from public.chat_messages where from_id = me and created_at > now() - interval '1 minute';
        if n >= 40 then raise exception using errcode = 'P0012', message = 'rate_limited'; end if;
    elsif tg_table_name = 'message_reactions' then
        if new.user_id <> me then return new; end if;
        select count(*) into n from public.message_reactions where user_id = me and created_at > now() - interval '1 minute';
        if n >= 60 then raise exception using errcode = 'P0012', message = 'rate_limited'; end if;
    elsif tg_table_name = 'chat_rooms' then
        if new.owner_id <> me then return new; end if;
        select count(*) into n from public.chat_rooms where owner_id = me and created_at > now() - interval '1 day';
        if n >= 10 then raise exception using errcode = 'P0012', message = 'rate_limited'; end if;
    end if;
    return new;
end;
$$;
revoke all on function public.flood_guard() from public, anon, authenticated, service_role;
drop trigger if exists ab_flood_guard on public.direct_messages;
create trigger ab_flood_guard before insert on public.direct_messages for each row execute function public.flood_guard();
drop trigger if exists ab_flood_guard on public.chat_messages;
create trigger ab_flood_guard before insert on public.chat_messages   for each row execute function public.flood_guard();
drop trigger if exists ab_flood_guard on public.message_reactions;
create trigger ab_flood_guard before insert on public.message_reactions for each row execute function public.flood_guard();
drop trigger if exists ab_flood_guard on public.chat_rooms;
create trigger ab_flood_guard before insert on public.chat_rooms      for each row execute function public.flood_guard();

-- 트리거 함수인데 search_path 가 없던 것
do $$ begin
    if to_regprocedure('public.chat_messages_bump_room()') is not null then
        alter function public.chat_messages_bump_room() set search_path = public;
    end if;
end $$;


-- ---------------------------------------------------------------------
-- 4. profiles — 이메일은 서버가 정한다 · 아바타는 신뢰 호스트만 · 직접 INSERT 로 '완료' 불가
-- ---------------------------------------------------------------------
-- 4-1. 내 행을 쓸 때 email 을 auth.users 의 것으로 덮어쓴다(차단 도메인 트리거가 진짜 주소를 보게 한다).
--      auth 이메일이 없는 계정(카카오 등)은 입력값을 유지. 이름이 aa_ 로 시작해 차단 트리거(profile_check_*)보다 먼저 돈다.
create or replace function public.profiles_email_derive()
returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ae text;
begin
    if me is null or me <> new.id then return new; end if;
    select u.email into ae from auth.users u where u.id = new.id;
    if ae is not null and ae <> '' then new.email := ae; end if;
    return new;
end;
$$;
revoke all on function public.profiles_email_derive() from public, anon, authenticated, service_role;
drop trigger if exists aa_profile_email_derive on public.profiles;
create trigger aa_profile_email_derive before insert or update of email on public.profiles
    for each row execute function public.profiles_email_derive();

-- 4-2. avatar_url: 로그인 제공자 CDN(Google·Kakao·Naver)과 이 프로젝트 스토리지 https 주소만. 그 밖은 비운다(오류 없이).
--      값이 바뀔 때만 검사하므로 기존 행의 다른 컬럼 수정은 영향 없다.
create or replace function public.profiles_avatar_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v text := new.avatar_url;
begin
    if v is null then return new; end if;
    if tg_op = 'UPDATE' and v is not distinct from old.avatar_url then return new; end if;
    v := btrim(v);
    if v collate "C" ~ '^http://([a-z0-9-]+\.)+kakaocdn\.net/' then v := 'https://' || substr(v, 8); end if;
    if char_length(v) > 300
       or v collate "C" !~ ('^https://((([a-z0-9-]+\.)+(googleusercontent\.com|ggpht\.com|kakaocdn\.net|pstatic\.net))'
                            || '|jkrpxijybuljdxkrbsan\.supabase\.co)/[A-Za-z0-9._~%/+=&?:@,;-]*$') then
        v := null;
    end if;
    new.avatar_url := v;
    return new;
end;
$$;
revoke all on function public.profiles_avatar_guard() from public, anon, authenticated, service_role;
drop trigger if exists aa_profile_avatar_guard on public.profiles;
create trigger aa_profile_avatar_guard before insert or update of avatar_url on public.profiles
    for each row execute function public.profiles_avatar_guard();

-- 4-3. 가드: 클라이언트가 직접 만든 행은 항상 profile_complete=false. 완료 표시는 finish_player_setup(definer)만 준다.
create or replace function public.profiles_privileged_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
    if current_user not in ('authenticated', 'anon') then return new; end if;
    if tg_op = 'INSERT' then
        new.role := 'user';
        new.banned_at := null; new.banned_by := null; new.ban_reason := null;
        new.nickname_needs_change := false;
        new.created_at := now();
        new.profile_complete := false;
        return new;
    end if;
    new.role := old.role;
    new.banned_at := old.banned_at; new.banned_by := old.banned_by; new.ban_reason := old.ban_reason;
    new.nickname_needs_change := old.nickname_needs_change;
    new.created_at := old.created_at;
    if old.profile_complete and not new.profile_complete then new.profile_complete := true; end if;
    if not old.profile_complete and new.profile_complete then
        -- 직접 UPDATE 로 '완료' 를 켜는 것도 막는다(설정 마무리는 finish_player_setup 만).
        new.profile_complete := false;
    end if;
    return new;
end;
$$;
revoke all on function public.profiles_privileged_guard() from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- 5. bingo_winners — v2 방(코드에 '-' 가 든 'v2-XXXXXX')은 DB 에 쓰지 않는다.
--    남은 v1 경로(영숫자 코드)는 형식·행 수·분당 총량을 제한하고 24시간이 지난 행은 지운다.
-- ---------------------------------------------------------------------
drop policy if exists "bingo_winners_insert_all" on public.bingo_winners;
create policy "bingo_winners_insert_all"
    on public.bingo_winners for insert with check (
        room_code ~ '^[A-Za-z0-9]{3,12}$'
        and char_length(nickname) between 1 and 30
        and at_draw between 0 and 500
        and lines between 1 and 30
    );
-- 읽기도 v1 코드만. v2 방 코드가 이 테이블을 통해 목록으로 새지 않게 한다.
drop policy if exists "bingo_winners_select_all" on public.bingo_winners;
create policy "bingo_winners_select_all"
    on public.bingo_winners for select using (room_code ~ '^[A-Za-z0-9]{3,12}$');
revoke update, delete on public.bingo_winners from anon, authenticated;

create or replace function public.bingo_winners_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    if new.nickname ~ '[\u0000-\u001f<>]' or new.nickname <> btrim(new.nickname) then
        raise exception using errcode = '22023', message = 'invalid_nickname';
    end if;
    new.claimed_at := now();
    if (select count(*) from public.bingo_winners where room_code = new.room_code) >= 64
       or (select count(*) from public.bingo_winners where claimed_at > now() - interval '1 minute') >= 300 then
        raise exception using errcode = 'P0012', message = 'rate_limited';
    end if;
    if random() < 0.05 then
        delete from public.bingo_winners where id in
            (select id from public.bingo_winners where claimed_at < now() - interval '24 hours' limit 200);
    end if;
    return new;
end;
$$;
revoke all on function public.bingo_winners_guard() from public, anon, authenticated, service_role;
drop trigger if exists bingo_winners_guard on public.bingo_winners;
create trigger bingo_winners_guard before insert on public.bingo_winners
    for each row execute function public.bingo_winners_guard();


-- 6-0. 삭제 RPC(delete_dm · delete_group_msg)는 본문과 첨부를 둘 다 비우는데 'body 또는 첨부 필수' CHECK 가 그 갱신을
--      거절해 삭제가 항상 실패했다. 삭제된 행(deleted_at)은 예외로 둔다.
alter table public.direct_messages drop constraint if exists dm_body_or_attach;
alter table public.direct_messages
    add constraint dm_body_or_attach check (body is not null or attachment_url is not null or deleted_at is not null);
alter table public.chat_messages drop constraint if exists chat_body_or_attach;
alter table public.chat_messages
    add constraint chat_body_or_attach check (body is not null or attachment_url is not null or deleted_at is not null);

-- ---------------------------------------------------------------------
-- 6. 항상 실패하던 모더레이션 RPC — chat_rooms 에는 created_by 가 없고 owner_id 다 (위 6-0 포함)
-- ---------------------------------------------------------------------
-- 삭제된 첨부의 스토리지 파일은 SQL 로 지울 수 없다(Supabase 가 storage.objects 직접 DELETE 를 막고, 지워도 실제 파일이 남는다).
-- 대신 경로를 이 대기열에 쌓고, 운영자가 서비스 키로 Storage API remove() 를 돌린다(docs/SECURITY.md). 앱 역할은 접근 불가.
create table if not exists public.lp_attachment_purge (
    path      text        primary key,          -- 'chat-attachments' 안의 경로(URL 인코딩 그대로). '<uid>/' 로 끝나면 폴더 전체
    queued_at timestamptz not null default now(),
    reason    text        not null default 'deleted'
);
alter table public.lp_attachment_purge enable row level security;
revoke all on public.lp_attachment_purge from public, anon, authenticated;

create or replace function public._queue_attachment_purge(p_url text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare pth text;
begin
    pth := substring(p_url from '/object/public/chat-attachments/([^?#]+)$');
    if pth is null then return; end if;
    insert into public.lp_attachment_purge(path, reason) values (pth, coalesce(p_reason, 'deleted'))
    on conflict do nothing;
end;
$$;
revoke all on function public._queue_attachment_purge(text, text) from public, anon, authenticated, service_role;

-- delete_dm: 정지·채팅정지 중에는 자기 메시지(증거)를 지우지 못한다. 그 밖은 기존과 같다(보낸 사람 본인, 5분 이내).
create or replace function public.delete_dm(p_msg_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        msg public.direct_messages%rowtype;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    select * into msg from public.direct_messages where id = p_msg_id;
    if not found then raise exception 'not_found'; end if;
    if msg.from_id <> me then raise exception 'not_author'; end if;
    if msg.deleted_at is not null then return jsonb_build_object('ok', true, 'already', true); end if;
    if not public.is_active() or public.has_active_sanction(me, 'chat_mute') then
        raise exception 'not_allowed';
    end if;
    if msg.created_at < now() - interval '5 minutes' then
        raise exception 'too_old';
    end if;

    perform public._queue_attachment_purge(msg.attachment_url, 'deleted');
    update public.direct_messages
       set deleted_at = now(),
           body = null,
           attachment_url = null, attachment_type = null,
           attachment_size = null, attachment_name = null
     where id = p_msg_id;
    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.delete_dm(bigint) from public, anon;
grant execute on function public.delete_dm(bigint) to authenticated;

-- delete_group_msg: 보낸 사람 또는 방장. 정지·채팅정지 중인 사람은 자기 메시지를 못 지운다(방장이 남의 메시지를 지우는 모더레이션은 유지).
create or replace function public.delete_group_msg(p_msg_id bigint)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        msg public.chat_messages%rowtype;
        is_room_creator boolean;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    select * into msg from public.chat_messages where id = p_msg_id;
    if not found then raise exception 'not_found'; end if;
    if msg.deleted_at is not null then return jsonb_build_object('ok', true, 'already', true); end if;

    select (owner_id = me) into is_room_creator
      from public.chat_rooms where id = msg.room_id;

    if msg.from_id <> me and not coalesce(is_room_creator, false) then
        raise exception 'not_authorized';
    end if;
    if msg.from_id = me
       and (not public.is_active() or public.has_active_sanction(me, 'chat_mute')) then
        raise exception 'not_allowed';
    end if;
    if msg.from_id = me and not coalesce(is_room_creator, false)
       and msg.created_at < now() - interval '5 minutes' then
        raise exception 'too_old';
    end if;

    perform public._queue_attachment_purge(msg.attachment_url, 'deleted');
    update public.chat_messages
       set deleted_at = now(),
           body = null,
           attachment_url = null, attachment_type = null,
           attachment_size = null, attachment_name = null
     where id = p_msg_id;
    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.delete_group_msg(bigint) from public, anon;
grant execute on function public.delete_group_msg(bigint) to authenticated;

create or replace function public.kick_group_chat_member(
    p_room uuid, p_target uuid
) returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        room_creator uuid;
begin
    if me is null then raise exception 'not_authenticated'; end if;
    if p_target = me then raise exception 'cannot_kick_self'; end if;

    select owner_id into room_creator
      from public.chat_rooms where id = p_room;
    if not found then raise exception 'room_not_found'; end if;
    if room_creator <> me then raise exception 'not_owner'; end if;

    if not exists (
        select 1 from public.chat_members
        where room_id = p_room and user_id = p_target
    ) then
        raise exception 'not_a_member';
    end if;

    delete from public.chat_members
     where room_id = p_room and user_id = p_target;

    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.kick_group_chat_member(uuid, uuid) from public, anon;
grant execute on function public.kick_group_chat_member(uuid, uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 7. 계정 삭제 감사 기록에서 이메일 제거(삭제를 요청한 사람의 이메일을 영구 보존하지 않는다)
-- ---------------------------------------------------------------------
create or replace function public.delete_my_account()
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare me uuid := auth.uid();
        snapshot jsonb;
begin
    if me is null then raise exception 'not_authenticated'; end if;

    select jsonb_build_object(
        'nickname', nickname,
        'role', role,
        'self_deleted', true,
        'created_at', created_at
    ) into snapshot from public.profiles where id = me;

    if exists(
        select 1 from public.profiles where id = me and role = 'super_admin'
    ) then
        raise exception 'super_admin_cannot_self_delete';
    end if;

    insert into public.admin_audit_log (admin_id, action, target_id, metadata)
    values (me, 'self_delete', me, coalesce(snapshot, '{}'::jsonb));

    -- 이 사람이 올린 채팅 이미지 폴더 전체를 삭제 대기열에 올린다(파일 삭제는 운영자 작업: docs/SECURITY.md)
    insert into public.lp_attachment_purge(path, reason) values (me::text || '/', 'account')
    on conflict do nothing;

    delete from auth.users where id = me;

    return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;


-- ---------------------------------------------------------------------
-- 8. reserved_nicknames — RLS 를 켠다(읽기는 그대로 열어 둔다: profiles_before_write 가 호출자 권한으로 읽는다)
-- ---------------------------------------------------------------------
alter table public.reserved_nicknames enable row level security;
drop policy if exists "reserved_nicknames_read" on public.reserved_nicknames;
create policy "reserved_nicknames_read" on public.reserved_nicknames for select using (true);


-- ---------------------------------------------------------------------
-- 9. 방문 통계 수집(lp_stat_ingest) — 열쇠 확인 + 예산. 운영 통계 마이그레이션이 없으면 건너뛴다.
--    열쇠가 아직 없으면(기본) 예전처럼 열려 있고 예산만 적용된다. 열쇠를 넣으면 Pages Function 이 body 에 k 를
--    같이 보낼 때만 받는다(공개 키로 직접 부르는 위조·범람 차단). 설정 방법은 docs/OPERATOR_SQL_2026-12-05.md §6.
-- ---------------------------------------------------------------------
do $ops$
begin
    if to_regclass('public.lp_hits') is null or to_regclass('public.lp_events') is null
       or to_regprocedure('public.lp_stat_ingest(jsonb)') is null then
        raise notice 'security-hardening: ops stats not installed, skipping lp_stat_ingest';
        return;
    end if;

    create table if not exists public.lp_stat_secret (
        id       int  primary key check (id = 1),
        key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
        set_at   timestamptz not null default now()
    );
    alter table public.lp_stat_secret enable row level security;
    revoke all on public.lp_stat_secret from anon, authenticated;

    execute $f$
    create or replace function public.lp_stat_ingest(p jsonb)
    returns void
    language plpgsql security definer
    set search_path = public
    as $body$
declare
    v_id  uuid;
    v_sid uuid;
    v_vid uuid;
    v_dur int;
    v_tz  text;
    v_hash text;
    v_keyed boolean := false;
begin
    if p is null or jsonb_typeof(p) <> 'object' then return; end if;

    select s.key_hash into v_hash from public.lp_stat_secret s where s.id = 1;
    if v_hash is not null then
        if encode(sha256(convert_to(coalesce(p->>'k', ''), 'UTF8')), 'hex') <> v_hash then
            return;
        end if;
        v_keyed := true;     -- 유효한 열쇠를 가진 호출(우리 Pages Function)
    end if;

    begin
        v_id  := (p->>'id')::uuid;
        v_sid := (p->>'sid')::uuid;
        v_vid := (p->>'vid')::uuid;
        v_dur := least(greatest(coalesce((p->>'dur')::numeric, 0), 0), 21600000)::int;
    exception when others then
        return;
    end;
    if v_id is null or v_sid is null or v_vid is null then return; end if;

    -- 새 페이지뷰에만 예산: 전체 분당 1500(열쇠 없는 호출에만) · 방문자 하루 400 · 세션 시간당 200.
    -- 열쇠가 있는 호출에 전체 상한을 걸지 않는다: 제3자가 예산을 먼저 채워 진짜 방문을 떨어뜨릴 수 없다(열쇠 없는 호출은 거절됨).
    if not exists (select 1 from public.lp_hits where id = v_id) then
        if not v_keyed
           and (select count(*) from public.lp_hits where ts > now() - interval '1 minute') >= 1500 then return; end if;
        if (select count(*) from public.lp_hits where vid = v_vid and ts > now() - interval '1 day') >= 400 then return; end if;
        if (select count(*) from public.lp_hits where sid = v_sid and ts > now() - interval '1 hour') >= 200 then return; end if;
    end if;

    v_tz := left(nullif(p->>'tz', ''), 50);
    if v_tz is not null then
        begin
            perform now() at time zone v_tz;
        exception when others then
            v_tz := null;
        end;
    end if;

    insert into public.lp_hits as h (
        id, vid, sid, path, sp, src, ref, kw, cmp, country, region, city, tz, asorg, dc,
        dev, os, br, inapp, lang, blang, vw, vh, is_new, vn, dur, me)
    values (
        v_id, v_vid, v_sid,
        left(coalesce(nullif(p->>'path', ''), '/'), 200),
        case when p->>'sp' ~ '^\d{1,4}$' then least((p->>'sp')::int, 9999)::smallint end,
        left(nullif(p->>'src', ''), 60),
        left(nullif(p->>'ref', ''), 120),
        left(nullif(p->>'kw', ''), 80),
        left(nullif(p->>'cmp', ''), 80),
        case when p->>'country' ~ '^[A-Z0-9]{2}$' then p->>'country' end,
        left(nullif(p->>'region', ''), 80),
        left(nullif(p->>'city', ''), 80),
        v_tz,
        left(nullif(p->>'asorg', ''), 80),
        coalesce(p->>'dc', '') = 'true',
        left(nullif(p->>'dev', ''), 10),
        left(nullif(p->>'os', ''), 16),
        left(nullif(p->>'br', ''), 16),
        left(nullif(p->>'inapp', ''), 16),
        left(nullif(p->>'lang', ''), 8),
        left(nullif(p->>'blang', ''), 16),
        case when p->>'vw' ~ '^\d{1,5}$' then least((p->>'vw')::int, 32000)::smallint end,
        case when p->>'vh' ~ '^\d{1,5}$' then least((p->>'vh')::int, 32000)::smallint end,
        coalesce(p->>'new', '') = 'true',
        case when p->>'vn' ~ '^\d{1,6}$' then (p->>'vn')::int end,
        v_dur,
        coalesce(p->>'me', '') = 'true')
    on conflict (id) do update
        set seen = now(),
            dur  = greatest(h.dur, excluded.dur)
        where h.sid = excluded.sid and h.ts > now() - interval '12 hours';

    -- 한 페이지뷰에 붙는 이벤트는 100개까지(같은 id 를 되풀이해 보내는 범람 차단)
    if jsonb_typeof(p->'ev') = 'array'
       and (select count(*) from public.lp_events where pv = v_id) < 100 then
        insert into public.lp_events (pv, sid, name, game, props)
        select v_id, v_sid, x->>'n', left(nullif(x->>'g', ''), 32),
               case when jsonb_typeof(x->'p') = 'object' and length((x->'p')::text) <= 300 then x->'p' end
          from jsonb_array_elements(p->'ev') with ordinality as t(x, i)
         where i <= 20 and coalesce(x->>'n', '') ~ '^[a-z_]{1,32}$';
    end if;

    if random() < 0.004 then
        perform public.lp_stat_housekeep();
    end if;
end;
$body$;
    $f$;

    revoke all on function public.lp_stat_ingest(jsonb) from public;
    grant execute on function public.lp_stat_ingest(jsonb) to anon, authenticated;
end
$ops$;


-- ---------------------------------------------------------------------
-- 9b. chat-attachments 스토리지 — 누구나 모든 채팅 이미지를 '목록' 으로 볼 수 있던 넓은 SELECT 정책을 걷어낸다.
--     (공개 버킷의 공개 URL 은 RLS 를 거치지 않으므로 이미 올라간 이미지 주소는 그대로 보인다. API 로 목록·조회는
--      올린 사람 본인, 그 사람 첨부를 받은 DM 상대, 그 사람 첨부가 있는 그룹방 멤버만 가능.)
--      버킷이 아직 공개인 한 '정확한 URL 을 아는 사람' 은 파일을 받을 수 있다 — 비공개 + 서명 URL 전환은 docs/SECURITY.md.
-- ---------------------------------------------------------------------
do $stor$
declare r record;
begin
    if to_regclass('storage.objects') is null or to_regprocedure('storage.foldername(text)') is null then
        raise notice 'security-hardening: storage schema not found, skipping chat-attachments policy';
        return;
    end if;

    for r in
        select policyname from pg_policies
         where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
           and coalesce(qual, '') ilike '%chat-attachments%'
           and coalesce(qual, '') !~* '(auth[.]uid|foldername|owner)'
    loop
        execute format('drop policy %I on storage.objects', r.policyname);
        raise notice 'security-hardening: dropped broad storage SELECT policy %', r.policyname;
    end loop;

    drop policy if exists "chat_attach_read_scoped" on storage.objects;
    create policy "chat_attach_read_scoped" on storage.objects for select to authenticated
        using (
            bucket_id = 'chat-attachments'
            and (
                (storage.foldername(name))[1] = auth.uid()::text
                or exists (select 1 from public.direct_messages m
                            where m.from_id::text = (storage.foldername(name))[1]
                              and m.to_id = auth.uid() and m.attachment_url is not null)
                or exists (select 1 from public.chat_messages c
                             join public.chat_members cm on cm.room_id = c.room_id
                            where c.from_id::text = (storage.foldername(name))[1]
                              and cm.user_id = auth.uid() and c.attachment_url is not null)
            )
        );
end
$stor$;


-- ---------------------------------------------------------------------
-- 10. 자체 점검 — 하나라도 빠졌으면 이 파일 전체가 취소된다
-- ---------------------------------------------------------------------
do $$
begin
    if has_table_privilege('authenticated', 'public.direct_messages', 'update')
       or not has_column_privilege('authenticated', 'public.direct_messages', 'read_at', 'update')
       or has_column_privilege('authenticated', 'public.direct_messages', 'body', 'update') then
        raise exception 'security-hardening aborted: direct_messages column grants not as expected';
    end if;
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'direct_messages'
                  and policyname = 'dm_insert_from') then
        raise exception 'security-hardening aborted: dm_insert_from still present';
    end if;
    if (select count(*) from pg_trigger where tgname = 'aa_dm_insert_normalize' and not tgisinternal) <> 1
       or (select count(*) from pg_trigger where tgname = 'ab_flood_guard' and not tgisinternal) <> 4 then
        raise exception 'security-hardening aborted: triggers missing';
    end if;
    if to_regclass('storage.objects') is not null and exists (
           select 1 from pg_policies
            where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
              and coalesce(qual, '') ilike '%chat-attachments%'
              and coalesce(qual, '') !~* '(auth[.]uid|foldername|owner)') then
        raise exception 'security-hardening aborted: broad chat-attachments SELECT policy still present';
    end if;
end $$;

-- ============================================================
-- 22. Friend blocks (2026-12-06)
-- See supabase/migrations/2026-12-06-friend-blocks.sql
-- (the friendships SELECT policy, send_friend_request and dm_inbox changes live in their
--  original definitions above; the pieces below are new)
-- ============================================================
-- ---------------------------------------------------------------------
-- 4. 차단 순간 보류 중인 게임 초대를 취소한다(RPC 든 클라이언트의 직접 upsert 든 같은 효과)
-- ---------------------------------------------------------------------
create or replace function public.friendship_block_effects()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
    update public.game_invites
       set status = 'cancelled', responded_at = now()
     where status = 'pending'
       and ((from_id = new.user_a and to_id = new.user_b) or (from_id = new.user_b and to_id = new.user_a));
    return null;
end;
$$;
revoke all on function public.friendship_block_effects() from public, anon, authenticated, service_role;
drop trigger if exists zz_friendship_block_effects on public.friendships;
create trigger zz_friendship_block_effects after insert or update of status on public.friendships
    for each row when (new.status = 'blocked') execute function public.friendship_block_effects();

-- ---------------------------------------------------------------------
-- 5. RPC — 차단 · 차단 해제 · 내가 차단한 사람
-- ---------------------------------------------------------------------
-- 이미 상대가 나를 차단해 둔 쌍이면 그 행을 건드리지 않는다(한 쌍에 행이 하나뿐이다). 결과는 같은 ok:true 다 —
-- 차단당한 쪽이 응답으로 차단 사실을 알아내지 못하게.
create or replace function public.block_user(p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    a uuid; b uuid;
    ex public.friendships%rowtype;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if p_target is null or p_target = me then return jsonb_build_object('ok', false, 'error', 'self'); end if;
    if not exists (select 1 from public.profiles p where p.id = p_target) then
        return jsonb_build_object('ok', false, 'error', 'not_found');
    end if;
    a := least(me, p_target); b := greatest(me, p_target);
    if (select count(*) from public.friendships f where f.blocked_by = me and f.status = 'blocked') >= 200 then
        return jsonb_build_object('ok', false, 'error', 'too_many');
    end if;
    loop
        select * into ex from public.friendships where user_a = a and user_b = b for update;
        if found then
            if ex.status <> 'blocked' then
                update public.friendships set status = 'blocked', blocked_by = me, blocked_at = now()
                    where user_a = a and user_b = b;
            end if;
            return jsonb_build_object('ok', true);
        end if;
        insert into public.friendships (user_a, user_b, requester_id, status, blocked_by, blocked_at)
            values (a, b, me, 'blocked', me, now()) on conflict (user_a, user_b) do nothing;
        if found then return jsonb_build_object('ok', true); end if;
    end loop;
end;
$$;
revoke all on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

-- 해제는 차단한 사람만. 해당 행이 없거나 내가 건 차단이 아니면 아무 일도 없고 removed=false 다.
create or replace function public.unblock_user(p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    gone int;
begin
    if me is null then return jsonb_build_object('ok', false, 'error', 'not_authenticated'); end if;
    if p_target is null or p_target = me then return jsonb_build_object('ok', false, 'error', 'self'); end if;
    delete from public.friendships
     where user_a = least(me, p_target) and user_b = greatest(me, p_target)
       and status = 'blocked' and blocked_by = me;
    get diagnostics gone = row_count;
    return jsonb_build_object('ok', true, 'removed', gone > 0);
end;
$$;
revoke all on function public.unblock_user(uuid) from public, anon;
grant execute on function public.unblock_user(uuid) to authenticated;

-- 공개 열(id, nickname, battle_tag, avatar_url)만 돌려준다.
create or replace function public.list_my_blocks()
returns table (user_id uuid, nickname text, battle_tag text, avatar_url text, blocked_at timestamptz)
language sql stable security definer set search_path = '' as $$
    select p.id, p.nickname, p.battle_tag, p.avatar_url, f.blocked_at
    from public.friendships f
    join public.profiles p on p.id = case when f.user_a = auth.uid() then f.user_b else f.user_a end
    where auth.uid() in (f.user_a, f.user_b) and f.status = 'blocked' and f.blocked_by = auth.uid()
    order by f.blocked_at desc nulls last, p.id
    limit 500;
$$;
revoke all on function public.list_my_blocks() from public, anon;
grant execute on function public.list_my_blocks() to authenticated;

do $$
begin
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'friendships'
                      and policyname = 'friendships_select_own' and qual like '%blocked_by%') then
        raise exception 'friend-blocks aborted: friendships select policy not in place';
    end if;
    if to_regprocedure('public.block_user(uuid)') is null or to_regprocedure('public.unblock_user(uuid)') is null
       or to_regprocedure('public.list_my_blocks()') is null then
        raise exception 'friend-blocks aborted: rpc missing';
    end if;
end $$;
