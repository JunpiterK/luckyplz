-- Apply after player-battle-tags and before the multiplayer web release.
begin;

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

-- Only pending invites are exclusive. Earlier installations also restricted
-- accepted, expired and cancelled history, blocking repeat invitations.
alter table public.game_invites drop constraint if exists game_invites_no_dup_pending;
create unique index if not exists game_invites_one_pending on public.game_invites(from_id,to_id) where status = 'pending';
-- Clients subscribe/read normally. Only the participant-scoped RPCs may write.
revoke insert, update, delete, truncate, references, trigger on public.game_invites from public, anon, authenticated;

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

notify pgrst, 'reload schema';
commit;
