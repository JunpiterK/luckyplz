-- Run with psql -v ON_ERROR_STOP=1 against a disposable Supabase-like database that already has
-- supabase/schema.sql (or the baseline schema) and 2026-12-05-reports-sanctions.sql applied. The unique-nicknames and
-- friend-visibility migrations may or may not be applied: nothing below depends on either, and the nickname trigger
-- (when present) is exercised by the rename section. Everything runs in one transaction and is rolled back at the end.
begin;
select gen_random_uuid() as rep, gen_random_uuid() as rep2, gen_random_uuid() as tgt, gen_random_uuid() as adm,
       gen_random_uuid() as stranger, gen_random_uuid() as t3, gen_random_uuid() as t4,
       gen_random_uuid() as t5, gen_random_uuid() as t6, gen_random_uuid() as t7, gen_random_uuid() as grp,
       gen_random_uuid() as adm2, gen_random_uuid() as rc, gen_random_uuid() as tc, gen_random_uuid() as tsess \gset
select least(:'rc'::uuid,:'tc'::uuid) as ca, greatest(:'rc'::uuid,:'tc'::uuid) as cb \gset
select least(:'rep'::uuid,:'tgt'::uuid) as a, greatest(:'rep'::uuid,:'tgt'::uuid) as b \gset
select least(:'rep2'::uuid,:'tgt'::uuid) as a2, greatest(:'rep2'::uuid,:'tgt'::uuid) as b2 \gset
insert into auth.users(id) values (:'rep'),(:'rep2'),(:'tgt'),(:'adm'),(:'stranger'),(:'t3'),(:'t4'),(:'t5'),(:'t6'),(:'t7'),
  (:'adm2'),(:'rc'),(:'tc');
insert into public.profiles(id,nickname,profile_complete) values
  (:'rep','ModReporter',true),(:'rep2','ModReporterTwo',true),(:'tgt','ModTarget',true),(:'adm','ModAdmin',true),
  (:'stranger','ModStranger',true),(:'t3','ModT3',true),(:'t4','ModT4',true),(:'t5','ModT5',true),
  (:'t6','ModT6',true),(:'t7','ModT7',true),(:'adm2','ModAdminTwo',true),(:'rc','ModRc',true),(:'tc','ModTc',true);
update public.profiles set role = 'super_admin' where id = :'adm';
update public.profiles set role = 'admin' where id = :'adm2';   -- a plain admin, not a super_admin
insert into public.friendships(user_a,user_b,requester_id,status,accepted_at) values
  (:'a',:'b',:'rep','accepted',now()),(:'a2',:'b2',:'rep2','accepted',now());

create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', message; end if; end; $$;
create function pg_temp.expect_error(command text, pattern text) returns void language plpgsql as $$
begin
    execute command;
    raise exception 'Expected error /%/ from: %', pattern, command;
exception when others or assert_failure then
    if sqlerrm !~ pattern then raise exception 'Wrong error "%" (wanted /%/) from: %', sqlerrm, pattern, command; end if;
end; $$;

-- Privileges: tables closed, internals hidden, anon cannot call anything.
select pg_temp.expect(
    not has_table_privilege('authenticated','public.player_reports','select')
    and not has_table_privilege('authenticated','public.player_sanctions','select')
    and not has_table_privilege('authenticated','public.moderation_audit','select')
    and not has_function_privilege('authenticated','public.has_active_sanction(uuid,text)','execute')
    and not has_function_privilege('authenticated','public.is_blocked_between(uuid,uuid)','execute')
    and not has_function_privilege('anon','public.submit_player_report(uuid,text,text,jsonb)','execute')
    and not has_function_privilege('anon','public.my_sanctions()','execute')
    and has_function_privilege('authenticated','public.submit_player_report(uuid,text,text,jsonb)','execute')
    and has_function_privilege('authenticated','public.ops_report_queue(text,int)','execute'),
    'privilege layout');

-- 25 DMs between rep and tgt, one deleted, so the 20-message cap and tombstones are exercised.
set local role authenticated;
select set_config('request.jwt.claim.sub', :'rep', true);
insert into public.direct_messages(from_id,to_id,body) select :'rep', :'tgt', 'hello '||g from generate_series(1,10) g;
select set_config('request.jwt.claim.sub', :'tgt', true);
insert into public.direct_messages(from_id,to_id,body) select :'tgt', :'rep', 'insult '||g from generate_series(1,15) g;
reset role;
update public.direct_messages set deleted_at = now() where body = 'insult 15';

-- Reports ---------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'rep', true);
select pg_temp.expect(public.submit_player_report(:'rep','abuse')->>'error' = 'self', 'self report refused');
select pg_temp.expect(public.submit_player_report(:'tgt','spam')->>'error' = 'invalid_reason', 'bad reason refused');
select pg_temp.expect(public.submit_player_report(:'tgt','abuse',repeat('x',301))->>'error' = 'note_too_long', 'long note refused');
select pg_temp.expect(public.submit_player_report(gen_random_uuid(),'abuse')->>'error' = 'not_found', 'unknown target refused');
select pg_temp.expect((public.submit_player_report(:'tgt','abuse','first note',
    '{"game":"offroad","room":"ABCDEF","evil":"x","source":{"a":1},"conversation_id":"not a uuid"}'::jsonb)->>'ok')::boolean,
    'report accepted');
select pg_temp.expect((public.submit_player_report(:'tgt','abuse','second note','{"game":"offroad"}'::jsonb)->>'updated')::boolean,
    'repeat updates the open report');
select pg_temp.expect_error('select * from public.player_reports', 'permission denied');
select pg_temp.expect_error('select public.ops_report_queue()', 'forbidden');
select pg_temp.expect_error('select public.ops_apply_sanction(''' || :'tgt' || ''',''warning'',''x'')', 'forbidden');
reset role;
select pg_temp.expect(count(*) = 1 and bool_and(note = 'second note' and status = 'open'
        and jsonb_array_length(evidence) = 20 and context = '{"game":"offroad"}'::jsonb), 'one open row, 20 evidence items, context whitelisted')
    from public.player_reports where reporter_id = :'rep';
select pg_temp.expect(bool_or(e->>'deleted' = 'true' and e->>'body' = 'insult 15') and bool_and(e->>'kind' = 'dm'),
    'evidence copied from the DM thread, tombstone kept')
    from public.player_reports r, jsonb_array_elements(r.evidence) e where r.reporter_id = :'rep';

-- A name report carries no chat log; the rolling quota is five new reports per 24 h.
set local role authenticated;
select pg_temp.expect((public.submit_player_report(:'t3','name')->>'ok')::boolean, 'name report accepted');
select public.submit_player_report(:'t4','cheating');
select public.submit_player_report(:'t5','unsporting');
select public.submit_player_report(:'t6','abuse');
select pg_temp.expect(public.submit_player_report(:'t7','abuse')->>'error' = 'rate_limited', 'sixth new report in 24h refused');
select pg_temp.expect((public.submit_player_report(:'t3','name','edited')->>'updated')::boolean, 'update still allowed at the quota');
reset role;
select pg_temp.expect(evidence = '[]'::jsonb, 'name report has no evidence') from public.player_reports where target_id = :'t3';

-- Second reporter, group-chat evidence ------------------------------------------------------
insert into public.chat_rooms(id,name,owner_id) values (:'grp','Mod group',:'rep2');
insert into public.chat_members(room_id,user_id,role) values (:'grp',:'rep2','owner'),(:'grp',:'tgt','member');
insert into public.chat_messages(room_id,from_id,body) values (:'grp',:'tgt','group insult'),(:'grp',:'rep2','reply');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'rep2', true);
select pg_temp.expect((public.submit_player_report(:'tgt','abuse','group',
    jsonb_build_object('conversation_id', :'grp', 'source', 'group'))->>'ok')::boolean, 'group report accepted');
reset role;
select pg_temp.expect(bool_and(e->>'kind' = 'group') and count(*) = 2, 'group evidence taken from chat_messages')
    from public.player_reports r, jsonb_array_elements(r.evidence) e where r.reporter_id = :'rep2';
-- A stranger cannot use somebody else's group as evidence source.
set local role authenticated;
select set_config('request.jwt.claim.sub', :'stranger', true);
select public.submit_player_report(:'tgt','abuse','x',jsonb_build_object('conversation_id', :'grp'));
reset role;
select pg_temp.expect(evidence = '[]'::jsonb, 'non-member gets no group evidence') from public.player_reports where reporter_id = :'stranger';

-- Evidence hardening: control characters, oversize bodies, refresh keeps the first snapshot ----------
insert into public.friendships(user_a,user_b,requester_id,status,accepted_at) values (:'ca',:'cb',:'rc','accepted',now());
insert into public.direct_messages(from_id,to_id,body)
    select :'tc', :'rc', repeat(chr(1), 500) || repeat(chr(8203), 20) || 'harass ' || g from generate_series(1,20) g;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'rc', true);
select pg_temp.expect((public.submit_player_report(:'tc','abuse','n' || chr(7) || 'ote')->>'ok')::boolean,
    'control-character bodies do not make the harasser unreportable');
reset role;
select pg_temp.expect(jsonb_array_length(evidence) = 20 and note = 'note'
        and not exists (select 1 from jsonb_array_elements(evidence) e where e->>'body' !~ '^harass [0-9]+$'),
    'control and zero-width characters stripped from evidence and note')
    from public.player_reports where reporter_id = :'rc';
select evidence as first_ev from public.player_reports where reporter_id = :'rc' \gset
insert into public.direct_messages(from_id,to_id,body) select :'tc', :'rc', repeat('y', 1900) || g from generate_series(1,3) g;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'rc', true);
select pg_temp.expect((public.submit_player_report(:'tc','abuse','again')->>'updated')::boolean, 'refresh of the open report');
reset role;
select pg_temp.expect(jsonb_array_length(evidence) = 23
        and (select jsonb_agg(e) from (select e from jsonb_array_elements(evidence) with ordinality t(e,i) where i <= 20 order by i) q) = :'first_ev'::jsonb
        and (select max(char_length(e->>'body')) from jsonb_array_elements(evidence) e) = 300,
    'refresh keeps the first snapshot, appends new ids, bodies cut to 300')
    from public.player_reports where reporter_id = :'rc';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'rc', true);
select public.submit_player_report(:'tc','abuse','third');
reset role;
select pg_temp.expect(jsonb_array_length(evidence) = 23, 'a second refresh adds nothing twice') from public.player_reports where reporter_id = :'rc';
select pg_temp.expect(jsonb_array_length(public._mod_fit_evidence(
        (select jsonb_agg(jsonb_build_object('id', g, 'body', repeat('z', 30000))) from generate_series(1,3) g), 50000)) = 1
    and public._mod_fit_evidence('[]') = '[]'::jsonb
    and public._mod_fit_evidence(jsonb_build_array(jsonb_build_object('body', repeat('z', 60000)))) = '[]'::jsonb,
    'oversize evidence degrades to fewer items instead of failing');

-- Queue --------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm', true);
select public.ops_report_queue('open', 50) as q \gset
select pg_temp.expect((:'q'::jsonb->>'ok')::boolean, 'queue ok');
select pg_temp.expect(
    (select (r->>'reporters')::int = 3 and (r->>'report_count')::int = 3 and r->>'nickname' = 'ModTarget'
            and (r->'reasons'->>'abuse')::int = 3 and (r->>'latest_note') is not null
       from jsonb_array_elements(:'q'::jsonb->'rows') r where r->>'target_id' = :'tgt'),
    'queue groups by target with distinct reporters and reason counts');
select (r->'report_ids')::text as rids from jsonb_array_elements(:'q'::jsonb->'rows') r where r->>'target_id' = :'tgt' \gset

-- Chat mute: enforced in both message paths, distinct error, lifts cleanly -----------------------
select public.ops_apply_sanction(:'tgt','chat_mute','abuse in chat',24, array(select jsonb_array_elements_text(:'rids'::jsonb)::bigint)) as ap \gset
select pg_temp.expect((:'ap'::jsonb->>'ok')::boolean and (:'ap'::jsonb->>'reports_marked')::int = 3, 'sanction marks the reports');
select (:'ap'::jsonb->>'sanction_id')::bigint as mute_id \gset
select set_config('request.jwt.claim.sub', :'tgt', true);
select pg_temp.expect_error(format('insert into public.direct_messages(from_id,to_id,body) values (%L,%L,%L)', :'tgt', :'rep', 'x'), 'chat_muted');
select pg_temp.expect_error(format('insert into public.chat_messages(room_id,from_id,body) values (%L,%L,%L)', :'grp', :'tgt', 'x'), 'chat_muted');
select pg_temp.expect(jsonb_array_length(public.my_sanctions()->'active') = 1
    and public.my_sanctions()->'active'->0->>'kind' = 'chat_mute', 'player sees the mute');
select set_config('request.jwt.claim.sub', :'rep', true);
insert into public.direct_messages(from_id,to_id,body) values (:'rep', :'tgt', 'the muted can still be written to');
select set_config('request.jwt.claim.sub', :'adm', true);
select pg_temp.expect((public.ops_report_queue('open',50)->'rows') = '[]'::jsonb or
    not exists (select 1 from jsonb_array_elements(public.ops_report_queue('open',50)->'rows') r where r->>'target_id' = :'tgt'),
    'handled reports leave the open queue');
select pg_temp.expect(jsonb_array_length(public.ops_report_queue('actioned',50)->'rows') >= 1, 'and appear under actioned');
select pg_temp.expect((public.ops_lift_sanction(:'mute_id')->>'ok')::boolean and public.ops_lift_sanction(:'mute_id')->>'error' = 'already_lifted', 'lift once');
select set_config('request.jwt.claim.sub', :'tgt', true);
insert into public.direct_messages(from_id,to_id,body) values (:'tgt', :'rep', 'allowed again');
select pg_temp.expect(jsonb_array_length(public.my_sanctions()->'active') = 0, 'mute gone from my_sanctions');

-- Expiry without lifting.
reset role;
insert into public.player_sanctions(target_id,kind,reason,starts_at,ends_at) values (:'tgt','chat_mute','old',now()-interval '2 days',now()-interval '1 day');
insert into public.direct_messages(from_id,to_id,body) values (:'tgt', :'rep', 'expired mute no longer blocks');

-- Multiplayer suspension: invitations, friend activity and follow targets of the VIEWER ----------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'rep', true);
select public.publish_friend_activity(gen_random_uuid(),1,'offroad','ABCDEF',repeat('A',22),true);
select set_config('request.jwt.claim.sub', :'tgt', true);
select pg_temp.expect(count(*) = 1, 'unsuspended viewer sees a friend') from public.get_friend_activities();
select activity_id as act from public.get_friend_activities() \gset
select pg_temp.expect(count(*) = 1, 'unsuspended viewer resolves the follow target') from public.get_friend_join_target(:'rep', :'act');
select public.publish_friend_activity(:'tsess',1,'offroad','GHJKMN',repeat('B',22),true);
select set_config('request.jwt.claim.sub', :'rep', true);
select pg_temp.expect(count(*) = 1 and bool_and(game_id = 'offroad' and can_join), 'friends can follow the unsuspended target')
    from public.get_friend_activities() where friend_id = :'tgt';
select activity_id as tact from public.get_friend_activities() where friend_id = :'tgt' \gset
select pg_temp.expect(count(*) = 1, 'and resolve its join target') from public.get_friend_join_target(:'tgt', :'tact');
select set_config('request.jwt.claim.sub', :'adm', true);
select (public.ops_apply_sanction(:'tgt','mp_suspend','cheating',null,'{}')->>'sanction_id')::bigint as sus_id \gset
select set_config('request.jwt.claim.sub', :'tgt', true);
select pg_temp.expect(count(*) = 0, 'suspended viewer sees no friend activity') from public.get_friend_activities();
select pg_temp.expect(count(*) = 0, 'suspended viewer gets no follow target') from public.get_friend_join_target(:'rep', :'act');
select pg_temp.expect_error(format('select public.send_game_invite(%L,%L,%L)', :'rep', 'dice', '/games/dice/'), 'mp_suspended');
select set_config('request.jwt.claim.sub', :'rep', true);
-- The suspended account is no follow target: friends see its status only, never a game, room or can_join.
select pg_temp.expect(count(*) = 1 and bool_and(game_id is null and not can_join and status = 'online'),
    'the suspended friend shows status only') from public.get_friend_activities() where friend_id = :'tgt';
select pg_temp.expect(count(*) = 0, 'a suspended target has no join target (old handle revoked)')
    from public.get_friend_join_target(:'tgt', :'tact');
select activity_id as tact2 from public.get_friend_activities() where friend_id = :'tgt' \gset
select pg_temp.expect(count(*) = 0, 'and the current handle resolves nothing') from public.get_friend_join_target(:'tgt', :'tact2');
select set_config('request.jwt.claim.sub', :'tgt', true);
select public.publish_friend_activity(:'tsess',2,'offroad','GHJKMN',repeat('B',22),true);
reset role;
select pg_temp.expect(count(*) = 0, 'a suspended account stores no game or room')
    from public.friend_activity_sessions where user_id = :'tgt' and (game_id is not null or room_code is not null);
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm', true);
select public.ops_lift_sanction(:'sus_id');
select set_config('request.jwt.claim.sub', :'tgt', true);
select public.publish_friend_activity(:'tsess',3,'offroad','GHJKMN',repeat('B',22),true);
select set_config('request.jwt.claim.sub', :'rep', true);
select pg_temp.expect(count(*) = 1 and bool_and(game_id = 'offroad' and can_join), 'lifting restores the follow target')
    from public.get_friend_activities() where friend_id = :'tgt';
select set_config('request.jwt.claim.sub', :'adm', true);
select set_config('request.jwt.claim.sub', :'tgt', true);
select pg_temp.expect(count(*) = 1, 'lifting restores friend activity') from public.get_friend_activities();
select pg_temp.expect(public.send_game_invite(:'rep', 'dice', '/games/dice/') is not null, 'and invitations');

-- Blocking helper and invite guard ---------------------------------------------------------
reset role;
select pg_temp.expect(not public.is_blocked_between(:'rep',:'tgt'), 'no block yet');
update public.friendships set status = 'blocked', blocked_by = :'rep' where user_a = :'a' and user_b = :'b';
select pg_temp.expect(public.is_blocked_between(:'rep',:'tgt') and public.is_blocked_between(:'tgt',:'rep'), 'block is symmetric for the helper');
select pg_temp.expect_error(format('insert into public.game_invites(from_id,to_id,game_type,game_url) values (%L,%L,%L,%L)',
    :'tgt', :'rep', 'dice', '/games/dice/'), 'blocked');
update public.friendships set status = 'accepted', blocked_by = null where user_a = :'a' and user_b = :'b';

-- Warning, acknowledge ------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm', true);
select pg_temp.expect(public.ops_apply_sanction(:'tgt','warning','be kind',null,'{}')->>'ok' = 'true', 'warning issued');
select pg_temp.expect(public.ops_apply_sanction(:'adm','warning','self',null,'{}')->>'error' = 'cannot_target_self', 'no self sanction');
select pg_temp.expect(public.ops_apply_sanction(:'tgt','chat_mute','',null,'{}')->>'error' = 'bad_reason', 'reason required');
select pg_temp.expect(public.ops_apply_sanction(:'tgt','shadowban','x',null,'{}')->>'error' = 'bad_kind', 'unknown kind refused');
select set_config('request.jwt.claim.sub', :'tgt', true);
select (public.my_sanctions()->'notices'->0->>'id')::bigint as wid \gset
select pg_temp.expect(public.my_sanctions()->'notices'->0->>'kind' = 'warning', 'unacknowledged warning listed');
select set_config('request.jwt.claim.sub', :'rep', true);
select pg_temp.expect((public.acknowledge_sanction(:'wid')->>'acknowledged')::boolean = false, 'only the target can acknowledge');
select set_config('request.jwt.claim.sub', :'tgt', true);
select pg_temp.expect((public.acknowledge_sanction(:'wid')->>'acknowledged')::boolean, 'target acknowledges');
select pg_temp.expect(jsonb_array_length(public.my_sanctions()->'notices') = 0, 'acknowledged warning disappears');

-- Rename: works for a PLAIN admin through the definer RPC (the nickname trigger would otherwise reset the flag) -----
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm2', true);
select public.ops_apply_sanction(:'tgt','rename','bad name',null,'{}') as rn \gset
select pg_temp.expect((:'rn'::jsonb->>'rename_flag_set')::boolean, 'plain admin: rename reports the flag as set');
select (:'rn'::jsonb->>'sanction_id')::bigint as ren_id \gset
reset role;
select pg_temp.expect(nickname_needs_change, 'row check: flag really set by a plain admin') from public.profiles where id = :'tgt';
select pg_temp.expect(owns_rename_flag, 'sanction owns the flag') from public.player_sanctions where id = :'ren_id';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm2', true);
select public.ops_apply_sanction(:'tgt','rename','again',null,'{}') as rn2 \gset
select pg_temp.expect((:'rn2'::jsonb->>'rename_flag_set')::boolean = false, 'second rename: nothing changed, reported as false');
select (:'rn2'::jsonb->>'sanction_id')::bigint as ren2_id \gset
select pg_temp.expect((public.ops_lift_sanction(:'ren_id')->>'rename_flag_cleared')::boolean = false,
    'lifting the owner while another rename is active hands the flag over');
reset role;
select pg_temp.expect(nickname_needs_change, 'flag still set after the first lift') from public.profiles where id = :'tgt';
select pg_temp.expect(bool_and(owns_rename_flag), 'ownership moved to the remaining sanction') from public.player_sanctions where id in (:'ren2_id');
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm2', true);
select pg_temp.expect((public.ops_lift_sanction(:'ren2_id')->>'rename_flag_cleared')::boolean, 'last lift clears the flag (plain admin)');
reset role;
select pg_temp.expect(not nickname_needs_change, 'row check: flag cleared') from public.profiles where id = :'tgt';

-- A flag set by something else (the duplicate-rename migration step) survives lifting a rename sanction.
select set_config('request.jwt.claim.sub', '', true);  -- operator edit: no JWT subject
update public.profiles set nickname_needs_change = true where id = :'tgt';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm2', true);
select public.ops_apply_sanction(:'tgt','rename','dup',null,'{}') as rn3 \gset
select pg_temp.expect((:'rn3'::jsonb->>'rename_flag_set')::boolean = false, 'pre-set flag: nothing changed');
select pg_temp.expect((public.ops_lift_sanction((:'rn3'::jsonb->>'sanction_id')::bigint)->>'rename_flag_cleared')::boolean = false,
    'lifting a sanction that never owned the flag clears nothing');
reset role;
select pg_temp.expect(nickname_needs_change, 'duplicate-rename flag survives the lift') from public.profiles where id = :'tgt';
select set_config('request.jwt.claim.sub', '', true);  -- operator edit: no JWT subject
update public.profiles set nickname_needs_change = false where id = :'tgt';

-- A client still cannot touch the flag directly.
set local role authenticated;
select set_config('request.jwt.claim.sub', :'tgt', true);
update public.profiles set nickname_needs_change = true where id = :'tgt';
reset role;
select pg_temp.expect(not nickname_needs_change, 'client cannot raise the flag') from public.profiles where id = :'tgt';

-- Ban reuses the existing banned_at path ----------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm', true);
select (public.ops_apply_sanction(:'tgt','ban','repeat offender',null,'{}')->>'sanction_id')::bigint as ban_id \gset
reset role;
select pg_temp.expect(banned_at is not null and ban_reason = 'repeat offender', 'ban sets banned_at') from public.profiles where id = :'tgt';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'tgt', true);
select pg_temp.expect(not public.is_active(), 'existing is_active() enforcement applies');
select pg_temp.expect(public.my_sanctions()->'active'->0->>'kind' = 'ban', 'banned player can still read why');
select set_config('request.jwt.claim.sub', :'adm', true);
select public.ops_lift_sanction(:'ban_id');
reset role;
select pg_temp.expect(banned_at is null, 'lifting the ban clears banned_at') from public.profiles where id = :'tgt';

-- Dismiss, audit, retention -----------------------------------------------------------------------
reset role;
select array_agg(id) as dids from public.player_reports where target_id = :'t4' \gset
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm', true);
select pg_temp.expect((public.ops_dismiss_reports(:'dids'::bigint[])->>'dismissed')::int = 1, 'dismiss');
select pg_temp.expect(jsonb_array_length(public.ops_report_queue('dismissed',50)->'rows') = 1, 'dismissed list');
select pg_temp.expect(jsonb_array_length(public.ops_report_queue('open',50)->'audit') between 5 and 20, 'audit tail returned');
reset role;
select pg_temp.expect(count(*) >= 8 and bool_and(admin_id in (:'adm', :'adm2')), 'every admin action logged') from public.moderation_audit;
update public.player_reports set handled_at = now() - interval '91 days' where reporter_id = :'rep';
set local role authenticated;
select set_config('request.jwt.claim.sub', :'adm', true);
select public.ops_report_queue('actioned',50);
reset role;
select pg_temp.expect(evidence = '[]'::jsonb, 'evidence blanked 90 days after handling') from public.player_reports where reporter_id = :'rep';
select pg_temp.expect(evidence <> '[]'::jsonb, 'recent evidence kept') from public.player_reports where reporter_id = :'rep2';

select 'reports-sanctions tests passed' as result;
rollback;
