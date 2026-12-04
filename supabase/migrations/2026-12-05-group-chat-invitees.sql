-- Qualify the invitee column separately from the PL/pgSQL friendship-loop variable.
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
