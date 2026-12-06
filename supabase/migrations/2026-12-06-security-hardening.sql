-- =====================================================================
-- Migration: 보안 강화 (DB 권한·메시지 위조·남용 방지)
-- Date:      2026-12-06
-- Apply:     2026-12-06-profile-column-privacy.sql 뒤에. 멱등 — 다시 돌려도 안전.
--
-- 막는 것
--   * DM 수신자가 받은 메시지의 발신자·본문·첨부를 고쳐 쓰고 신고 증거를 위조하던 구멍
--   * 메시지 created_at/read_at 을 클라이언트가 정하던 것(미래 날짜 고정·읽음 위장·5분 삭제창 우회)
--   * 정지된 사용자가 친구에게 DM 을 보내던 것(예전 허용 정책이 is_active() 를 우회)
--   * 채팅 메시지·멤버 역할을 UPDATE 로 바꾸던 것, 정지·채팅정지 상태에서 기록을 지우던 것
--   * 첨부·아바타 URL 에 외부 주소를 심어 열람자 IP 를 수집하던 것
--   * profiles.email 위조(이메일 도메인 차단 우회), 직접 INSERT 로 profile_complete=true 를 만들던 것
--   * bingo_winners 의 무제한 익명 쓰기와 v2 방 코드 노출
--   * lp_stat_ingest 를 공개 키로 직접 불러 통계를 위조·범람시키던 것
--   * DM·그룹 메시지·방 생성·반응의 무제한 연타
--   * kick_group_chat_member / delete_group_msg 가 없는 컬럼(created_by)을 읽어, delete_dm / delete_group_msg 가
--     body·첨부 CHECK 에 걸려 항상 실패하던 것
--   * delete_my_account 감사 기록에 이메일이 영구 보존되던 것
--   * 첨부 URL 의 '..'·퍼센트 인코딩 구간으로 다른 사람 폴더 파일을 내 메시지에 거는 것
--   * 정지·채팅정지 상태에서 delete_dm / delete_group_msg 로 자기 메시지 증거를 지우던 것
--   * 열쇠 없이 통계 예산을 채워 진짜 방문을 떨어뜨리던 것(열쇠가 있는 호출은 전체 상한을 건너뜀)
--   * chat-attachments 의 넓은 SELECT 정책(누구나 모든 채팅 이미지 목록 조회) — 올린 사람·상대·방 멤버로 좁힘
--
-- 클라이언트 호환: 클라이언트가 실제로 쓰는 경로(read_at UPDATE, last_read_at UPDATE, 메시지 INSERT,
--   RPC)는 전부 그대로 동작한다. 새로 거절되는 것은 위 위조 경로뿐이다.
--
-- 되돌리기: docs/OPERATOR_SQL_2026-12-05.md §6
-- =====================================================================
begin;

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

    -- 행동 신호 칸·표시 표(2026-12-07-ops-behavior.sql 과 같은 정의). 없으면 ingest 가 실행 때 실패하므로 먼저 만든다
    alter table public.lp_hits add column if not exists wat int check (wat between 0 and 21600000);
    alter table public.lp_hits add column if not exists act int check (act between 0 and 21600000);
    alter table public.lp_hits add column if not exists inp int check (inp between 0 and 9999);
    alter table public.lp_hits add column if not exists fi  int check (fi between 0 and 3600000);
    alter table public.lp_hits add column if not exists rd  smallint check (rd between 0 and 999);
    alter table public.lp_hits add column if not exists rm  text check (rm ~ '^[0-9a-f]{8}$');

    -- 운영자 표시 표: vid(방문자) 또는 org(통신사 이름)에 me(내 기기)·known(아는 사람)·ok(확인된 사람) 표시. 상황판이 읽는다.
    create table if not exists public.lp_ops_tags (
        kind text        not null check (kind in ('vid', 'org')),
        key  text        not null check (char_length(key) between 1 and 80),
        tag  text        not null check (tag in ('me', 'known', 'ok')),
        note text        not null default '' check (char_length(note) <= 120),
        at   timestamptz not null default now(),
        primary key (kind, key)
    );
    alter table public.lp_ops_tags enable row level security;
    revoke all on public.lp_ops_tags from anon, authenticated;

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
        dev, os, br, inapp, lang, blang, vw, vh, is_new, vn, dur, me,
        wat, act, inp, fi, rd, rm)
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
        (coalesce(p->>'me', '') = 'true'
         or exists (select 1 from public.lp_ops_tags g where g.kind = 'vid' and g.key = v_vid::text and g.tag = 'me')),
        -- 행동 신호(2026-12-07): 키가 없으면 null = 신호 없음(옛 클라이언트·옛 행)
        case when p->>'wat' ~ '^\d{1,9}$' then least((p->>'wat')::bigint, 21600000)::int end,
        case when p->>'act' ~ '^\d{1,9}$' then least((p->>'act')::bigint, 21600000)::int end,
        case when p->>'inp' ~ '^\d{1,6}$' then least((p->>'inp')::int, 9999) end,
        case when p->>'fi'  ~ '^\d{1,9}$' then least((p->>'fi')::bigint, 3600000)::int end,
        case when p->>'rd'  ~ '^\d{1,5}$' then least((p->>'rd')::int, 999)::smallint end,
        case when p->>'rm'  ~ '^[0-9a-f]{8}$' then p->>'rm' end)
    on conflict (id) do update
        set seen = now(),
            dur  = greatest(h.dur, excluded.dur),
            wat  = greatest(h.wat, excluded.wat),
            act  = greatest(h.act, excluded.act),
            inp  = greatest(h.inp, excluded.inp),
            rd   = greatest(h.rd,  excluded.rd),
            fi   = coalesce(h.fi, excluded.fi),
            rm   = coalesce(h.rm, excluded.rm)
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

notify pgrst, 'reload schema';
commit;
