-- Run against a disposable Supabase database with psql -v ON_ERROR_STOP=1.
begin;
select gen_random_uuid() as owner, gen_random_uuid() as first, gen_random_uuid() as second,
       gen_random_uuid() as outsider \gset
insert into auth.users(id) values (:'owner'),(:'first'),(:'second'),(:'outsider');
insert into public.friendships(user_a,user_b,requester_id,status,accepted_at)
select least(:'owner'::uuid,f),greatest(:'owner'::uuid,f),:'owner','accepted',now()
from unnest(array[:'first'::uuid,:'second'::uuid]) as friends(f);

create function pg_temp.expect(ok boolean, reason text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%',reason; end if; end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub',:'owner',true);
select public.create_group_chat('Group create regression',
    array[:'first'::uuid,:'second'::uuid,:'owner'::uuid,:'first'::uuid]) as result \gset
select pg_temp.expect((:'result'::jsonb->>'ok')::boolean,'create must succeed');
select :'result'::jsonb->>'room_id' as room \gset
select pg_temp.expect(count(*)=3 and count(*) filter(where user_id=:'owner' and role='owner')=1
    and count(*) filter(where user_id in (:'first',:'second') and role='member')=2,
    'one owner and two distinct accepted invitees') from public.chat_members where room_id=:'room';
select pg_temp.expect(public.create_group_chat('Rejected group regression',array[:'first'::uuid,:'outsider'::uuid])->>'error'='not_friends',
    'a nonfriend rejects the entire request');
select pg_temp.expect(not exists(select from public.chat_rooms where name='Rejected group regression' and owner_id=:'owner'),
    'a denied creation must not leave a room');
rollback;
