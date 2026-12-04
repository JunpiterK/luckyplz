-- Assign a public tag to every registered account, including accounts still in profile setup.
-- Apply in the Supabase SQL Editor as the project's postgres role before releasing
-- the web client. Re-running this transaction preserves assigned tags.
-- Back up and restore auth.users, the account_battle_tags mapping, profiles, and the
-- sequence together, including its high-water mark. Gaps after deletions/rollbacks
-- are intentional. Resetting to the largest surviving tag can reissue retired numbers.
begin;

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

-- Only the operator maintains the reserved names used by both validators.
revoke insert, update, delete, truncate, references, trigger on public.reserved_nicknames from public, anon, authenticated;

create or replace function public.check_nickname_available(candidate text)
returns table(available boolean, reason text)
language plpgsql security definer
set search_path = ''
as $$
declare
    lc text;
begin
    if candidate is null then
        return query select false, 'invalid'::text; return;
    end if;
    lc := lower(candidate);
    if char_length(candidate) < 2 or char_length(candidate) > 20 then
        return query select false, 'invalid'::text; return;
    end if;
    if candidate !~ '^[A-Za-z0-9_\-가-힣]+$' then
        return query select false, 'invalid'::text; return;
    end if;
    if exists (select 1 from public.reserved_nicknames where nickname_lower = lc) then
        return query select false, 'reserved'::text; return;
    end if;
    return query select true, null::text;
end;
$$;

grant execute on function public.check_nickname_available(text) to authenticated, anon;

-- First setup may personalize just the base. Lock the registry before the
-- profile in every signup path and commit both choices in the same transaction.
create or replace function public.finish_player_setup(
    p_nickname text, p_email text, p_avatar_url text, p_bio text, p_tag_name text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    me uuid := auth.uid();
    account public.account_battle_tags%rowtype;
    profile public.profiles%rowtype;
    base text;
    reserved_base text;
begin
    if me is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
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
        if not account.setup_locked then
            update public.account_battle_tags
               set battle_tag = base || '#' || split_part(account.battle_tag, '#', 2), setup_locked = true
             where user_id = me;
        end if;
        insert into public.profiles(id, nickname, email, avatar_url, bio, profile_complete)
            values (me, p_nickname, p_email, p_avatar_url, p_bio, true)
            on conflict (id) do update set nickname = excluded.nickname, email = excluded.email,
                avatar_url = excluded.avatar_url, bio = excluded.bio, profile_complete = true
            returning * into profile;
    end if;
    return to_jsonb(profile);
end;
$$;
revoke all on function public.finish_player_setup(text,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.finish_player_setup(text,text,text,text,text) to authenticated;

create or replace function public.find_public_players(identifier text)
returns table(id uuid, nickname text, battle_tag text, avatar_url text, bio text, profile_complete boolean, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
    select p.id, p.nickname, p.battle_tag, p.avatar_url, p.bio, p.profile_complete, p.created_at
    from public.profiles p
    where strpos(identifier, '#') > 0 and lower(p.battle_tag) = lower(btrim(identifier) collate "C")
    union all
    select p.id, p.nickname, p.battle_tag, p.avatar_url, p.bio, p.profile_complete, p.created_at
    from public.profiles p
    where strpos(identifier, '#') = 0 and lower(p.nickname) = lower(btrim(identifier))
    limit 2;
$$;
revoke all on function public.find_public_players(text) from public, anon, authenticated, service_role;
grant execute on function public.find_public_players(text) to anon, authenticated;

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
        return jsonb_build_object('ok', false, 'error', 'blocked');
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

notify pgrst, 'reload schema';
commit;
