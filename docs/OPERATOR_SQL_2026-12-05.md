# 운영자 SQL 적용 순서 — 2026-12-05 (최종)

Supabase → SQL Editor 에 **아래 순서대로 한 파일씩** 붙여 넣고 Run. 전부 멱등(다시 돌려도 안전)이고 `begin/commit` 으로 감싸져 있어 중간에 실패하면 그 파일은 통째로 취소된다.
클라이언트는 **적용 전에도 후에도** 동작한다(없는 RPC·컬럼은 PGRST202/42883/42703 으로 보고 옛 동작으로 폴백). 배포 순서는 상관없다(**§5 만 예외 — 새 클라이언트가 먼저**).

선행 조건(이미 적용돼 있어야 함): `2026-04-21-admin-rbac.sql`, `2026-12-04-player-battle-tags.sql`, `2026-12-04-friend-activity.sql`.
`schema.sql` 은 아래 다섯 파일을 합친 거울이다. 기존 DB 는 아래 파일을 순서대로 적용한다. (새 DB 에 `schema.sql` 을 통째로 돌리면 예전부터 있던 `reaction_attempts` 인덱스 오류 한 건에서 멈추므로 한 번에 실행하지 말 것.)

## 0. 사전 확인 (붙여 넣고 결과만 본다)

```sql
-- (a) 닉네임 유일성은 lower() 로 대소문자를 접는다. DB ctype 이 C/POSIX 면 ÉDI/édi, ИВАН/иван 이 다른 이름이 된다.
select lower(U&'\00C9\0414\0419') = U&'\00E9\0434\0439' as ctype_ok,
       (select datctype from pg_database where datname = current_database()) as ctype;
-- (b) 지금 중복 닉네임이 몇 개인가 (2번 파일이 먼저 만든 계정만 남기고 나머지는 임시 이름으로 바꾼다)
select lower(normalize(nickname, nfkc)) as k, count(*) from public.profiles group by 1 having count(*) > 1;
```

**기대:** (a) `ctype_ok = true`. `false` 면 **2번 파일을 돌리지 말 것** — 파일 맨 위 가드가 어차피 `unique-nicknames aborted, nothing applied` 로 전체를 취소한다. (b) 0행이면 중복 없음.

## 적용 순서

| # | 파일 | 한 줄 요약 | 기대 출력 |
|---|---|---|---|
| 1 | `2026-12-05-profile-privileged-columns.sql` | **먼저.** 로그인한 누구나 자기 `role`·`banned_at` 을 직접 고칠 수 있던 구멍을 막는다 | `Success. No rows returned` |
| 2 | `2026-12-05-unique-nicknames.sql` | 닉네임 계정당 1개·전역 유일(대소문자·전각·악센트 무시), 다국어 한 문자권, 중복은 먼저 만든 계정만 유지 | `NOTICE: unique-nicknames: renamed N duplicate account(s) ...` 후 `Success` (N = 임시 이름을 받은 계정 수, 0 가능) |
| 3 | `2026-12-05-friend-visibility.sql` | 방해 금지=게임·방 숨김, 오프라인 표시 중엔 접속 시각 갱신 중지 | `Success. No rows returned` |
| 4 | `2026-12-05-reports-sanctions.sql` | 신고 접수·운영자 큐·경고/채팅 정지/멀티 정지/계정 정지/닉네임 변경 요구 (1번 내용 포함) | `Success. No rows returned` |
| 5 | `2026-12-06-profile-column-privacy.sql` | **새 클라이언트 빌드가 라이브가 된 뒤에.** 오프라인 표시가 테이블 직접 조회로 드러나던 구멍을 막는다(아래 §5) | `Success. No rows returned` |

- **1번을 맨 앞에 두는 이유:** 단독으로 구멍을 닫는다. 정지·밴 시스템 전체가 `banned_at`/`role` 을 믿고 있어서, 이게 열려 있으면 4번의 제재가 자기 계정 한 줄로 풀린다.
- **2·3·4번은 서로 순서 무관.** 3번과 4번이 `publish_friend_activity()`·`current_friend_sessions()` 의 *같은 최종 본문*을 선언하고 `is_mp_suspended()` 를 호출한다(3번은 그 함수가 없을 때만 `false` 자리표시로 만들고, 4번이 진짜로 덮는다). 4가지 순서(3·4번 뒤바꿈, 1번 맨 뒤, 1번 생략 포함)·각 2회 적용 후 DB 함수·트리거·정책·권한 지문이 전부 같음을 확인했다.
- 적용 후 `2026-12-04-player-battle-tags.sql`, `redeploy-auth-security.sql`, `2026-12-04-friend-activity.sql` 을 **다시 돌리지 말 것**(옛 닉네임 함수·`current_friend_sessions` 로 되돌아가 정지 가드가 사라진다).

## 적용 전 / 후

| | 적용 전 | 적용 후 |
|---|---|---|
| 1 | 자기 행에 `update profiles set banned_at=null` / `role='super_admin'` 이 통한다 | 클라이언트 역할은 `role·banned_*·ban_reason·nickname_needs_change·created_at` 불변, `profile_complete` true→false 불가. 닉네임·소개·아바타는 그대로 수정 가능. 관리 RPC·SQL 에디터·service_role 은 영향 없음 |
| 2 | 중복 닉네임 허용. 클라이언트가 새 규칙을 로컬에서만 안내 | 서버가 유일성·한 문자권·예약어(키릴 `арі` 같은 모양 같은 글자 포함)·결합 기호 3개 이하·30일 쿨다운을 강제 |
| 3 | 방해 금지 때 옛 클라이언트·열린 탭은 서버가 못 막는다 | 서버가 막는다. 오프라인 표시 중엔 `last_seen_at` 갱신 안 됨 |
| 4 | 신고 창은 "신고 기능을 아직 쓸 수 없어요" | 신고 접수, `/ops/` 큐, 제재 집행(아래) |

제재 집행: 채팅 정지=DM·그룹 채팅 쓰기 차단 / 멀티 정지=게임 초대 차단 + **본인이 친구 활동을 못 봄 + 친구들에게 이 계정의 게임·방·참가 버튼이 안 보임(상태만 보임) + 방 정보 저장 안 됨** / 계정 정지=기존 `banned_at` / 닉네임 변경 요구=`nickname_needs_change`(일반 admin 도 설정·해제 가능. 중복 정리 단계가 먼저 세운 플래그는 제재를 풀어도 지워지지 않는다).
신고 증거(채팅 20줄)는 제어문자 제거·줄당 300자 컷, 너무 크면 오래된 것부터 줄여 저장(신고 자체는 항상 접수). 같은 사람을 다시 신고하면 **첫 증거를 유지**하고 새 메시지만 덧붙인다. 처리 후 90일 지나면 증거는 비워진다.

## 롤백

```sql
-- 1 (구멍이 다시 열린다)
drop trigger if exists aa_profile_privileged_guard on public.profiles;
drop function if exists public.profiles_privileged_guard();
-- 2
drop trigger if exists bind_profile_nickname on public.profiles;
drop index if exists public.profiles_nickname_key_uidx;
-- 3 (방해 금지로 바꾸는 순간 기존 세션을 지우는 트리거만 끔 — 게임·방 숨김 자체는 함수 본문에 남는다)
drop trigger if exists mask_friend_activity_dnd on public.profiles;
drop function if exists public.mask_friend_activity_dnd();
-- 4 (제재 집행만 끔. 표·신고 데이터는 남는다)
drop trigger if exists zz_chat_mute_guard on public.direct_messages;
drop trigger if exists zz_chat_mute_guard on public.chat_messages;
drop trigger if exists zz_game_invite_moderation_guard on public.game_invites;
create or replace function public.is_mp_suspended(p_user uuid) returns boolean
    language sql stable security definer set search_path = '' as 'select false';
```

- 2번 롤백 뒤 옛 `check_nickname_available`·`find_public_players` 는 `2026-12-04-player-battle-tags.sql` 을 다시 돌려 복원. 임시 이름으로 바뀐 계정은 되돌아가지 않는다(`nickname_changes` 에 이전 이름이 있다).
- 3번의 `publish_friend_activity`·`current_friend_sessions` 본문은 4번과 같은 텍스트라 되돌리지 않는다(정지 가드를 지키기 위해). 정말 옛 본문이 필요하면 `2026-12-04-friend-activity.sql` 재실행 — 이때 멀티 정지 가드도 같이 사라진다.
- 데이터까지 지우기: `drop table public.moderation_audit, public.player_sanctions, public.player_reports;` (되돌릴 수 없음, 증거 포함).

## 적용 후 확인 (1분)

1. **구멍 닫힘** — SQL Editor 에서(`<내 uuid>` 는 본인 계정 id):
   ```sql
   begin;
   set local role authenticated;
   select set_config('request.jwt.claim.sub', '<내 uuid>', true);
   update public.profiles set role = 'user' where id = '<내 uuid>';   -- 운영자 본인은 super_admin 이라 '내리기'로 확인한다
   reset role;
   select role from public.profiles where id = '<내 uuid>';   -- super_admin 그대로여야 한다(가드가 없으면 user 로 바뀐다)
   rollback;
   ```
2. **가드 설치** — 아래가 `true | true | true` 여야 한다(멀티 정지 가드가 3·4번 순서와 무관하게 살아 있음):
   ```sql
   select (select prosrc like '%has_active_sanction%' from pg_proc where proname = 'is_mp_suspended'),
          (select prosrc like '%is_mp_suspended(auth.uid())%' from pg_proc where proname = 'current_friend_sessions'),
          (select prosrc like '%is_mp_suspended(me)%' from pg_proc where proname = 'publish_friend_activity');
   ```
3. 두 계정으로 같은 닉네임(대소문자·악센트만 다르게)을 시도 → "이미 쓰는 이름".
4. 한 계정을 방해 금지로 → 친구 계정 메신저에서 게임·따라가기가 사라진다.
5. 메신저 대화 머리의 `⋯` → 신고 → `/ops/` 큐에 나타난다. 일반 admin 으로 '닉네임 변경 요구' → 대상 계정이 다음 접속 때 이름 설정 화면으로 간다.

## 알려진 한계 (이번에 일부러 안 고친 것)

- **(해결됨 — §5)** "오프라인 표시"가 `profiles` 직접 조회로 드러나던 문제는 `2026-12-06-profile-column-privacy.sql` 로 닫았다. §5 를 적용하기 전까지는 `manual_status`·`last_seen_at`·`email` 이 누구에게나 읽힌다.
- **DB 가 못 막는 것:** 게임 열기, 손님으로 방 참가, 방 안 채팅(방은 기기 단위 P2P). 채팅/멀티 정지는 로그인 계정 기능(DM·그룹·초대·친구 따라가기)만 제한한다.
- **예약어 비교는 작은 혼동 문자표**(키릴→라틴 20자, 라틴 악센트 제거)뿐이다. 숫자 `0/1` 치환, 뒤에 숫자·`_`·`-` 를 붙인 변형(`admin2`, `admin_`), 전체 유니코드 혼동 문자는 다루지 않는다.
- **클라이언트 미러:** `public/js/supabase-config.js` 의 `LP_NICK_FAMILIES` 는 서버의 결합 기호 상한(3개)을 아직 반영하지 않는다(서버가 최종 판정이라 안전, 안내 문구만 어긋날 수 있음).
- 운영자 SQL 에디터/service_role 로 직접 고치는 행은 가드를 지나간다(의도).

## 5. profile-column-privacy (2026-12-06)

**언제:** 이 변경이 담긴 클라이언트 빌드가 라이브가 된 **뒤 10분 이상** 지나서 붙여 넣는다(열린 탭이 새 빌드로 갈아타는 시간). 클라이언트는 적용 전에도 동작한다. 멱등, 다시 돌려도 안전. 선행: 위 1~4번.

**기대 출력:** `Success. No rows returned` (두 번째부터 `NOTICE: policy "invites_insert_from_friend" ... does not exist, skipping` 은 정상).

**바뀌는 것**
- `anon`·`authenticated` 는 `profiles` 에서 **공개 컬럼만** SELECT: `id, nickname, battle_tag, avatar_url, bio, profile_complete, created_at, nickname_key`. `email`·`manual_status`·`last_seen_at`·`updated_at`(갱신 시각도 접속 흔적)·`role`·`banned_*`·`ban_reason`·`nickname_needs_change`·동의 시각, 앞으로 추가될 컬럼은 전부 비공개.
- 내 행은 `get_my_profile()` RPC 로만 읽는다(로그인, 상태 복원, 관리자·ops 게이트). 관리자 목록은 기존 `admin_list_users`(관리자 전용)가 그대로.
- `send_game_invite` 가 숨은(또는 정지된) 친구에게도 평소처럼 성공한다. 발신자가 자기 `game_invites` 행을 볼 수 있어서, 에러만 없애면 "행이 안 생김" 이 흔적이 된다. 그래서 행은 만들고, 숨은 사람의 새 클라이언트가 토스트를 띄우지 않는다.
- **접속 흔적을 `profiles` 에 쓰지 않는다.** 컬럼을 잠가도 `GET /rest/v1/profiles?select=id,nickname` 은 행을 물리 저장 순서로 돌려주고, UPDATE 는 행을 옮긴다. 예전 하트비트는 보이는 사람의 행만 45초마다 다시 써서 활동 중인 행이 뒤로 밀렸고, 숨은 사람의 행만 제자리에 남았다(비공개 컬럼 없이도 구분 가능). 이제 `presence_heartbeat()`·`set_manual_status()` 는 새 비공개 테이블 `profile_presence`(RLS 켬, API 롤 권한 없음)에만 쓴다. 상태 전환도 옮겼다 — 행이 한 번 튀는 시각이 실시간 접속 목록에서 사라지는 시각과 겹치면 '방금 숨었다' 로 읽혀서다. `profiles.manual_status`·`last_seen_at` 컬럼은 남기되 죽은 컬럼이다(COMMENT 표기, 더는 갱신·조회 안 함).
- **읽음 표시를 서버가 막는다.** 숨김 중인 계정이 `direct_messages.read_at` 을 쓰거나 `chat_members.last_read_at` 을 앞으로 보내면(직접 UPDATE 든 `mark_group_chat_read` 든) 오류 없이 이전 값이 유지된다. 옛 탭이 새도 안전하다. 새 클라이언트는 숨김 동안 읽음을 쥐고 있다가 보임으로 바꾼 뒤(상태 변경이 커밋된 다음) 한꺼번에 쓴다.
- `nickname_changes` 관리자 정책은 `is_admin()` 으로, 쓸 수 없던 `invites_insert_from_friend` 정책은 삭제. `profiles` 가 realtime 발행에 있으면 뺀다.

**설치 확인 (한 줄)** — 기대값 `false | true | true | true | true | true | true`:
```sql
select (select bool_or(has_column_privilege(r,'public.profiles',c,'select'))
          from unnest(array['anon','authenticated']) r,
               unnest(array['email','manual_status','last_seen_at','updated_at','role','banned_at','ban_reason','nickname_needs_change']) c) as "비공개컬럼_읽힘",
       has_column_privilege('anon','public.profiles','nickname','select') as "공개컬럼_열림",
       to_regprocedure('public.get_my_profile()') is not null as "내프로필_RPC",
       coalesce((select relrowsecurity and not has_table_privilege('anon','public.profile_presence','select')
                   and not has_table_privilege('authenticated','public.profile_presence','select')
                   from pg_class where oid = to_regclass('public.profile_presence')), false) as "접속테이블_비공개",
       (select prosrc !~* 'update\s+public\.profiles' and prosrc like '%profile_presence%'
          from pg_proc where proname = 'presence_heartbeat' and pronamespace = 'public'::regnamespace) as "하트비트_profiles_미기록",
       (select count(*) = 2 from pg_trigger where tgname = 'zz_hidden_read_marks' and not tgisinternal) as "읽음_가드",
       (select prosrc like '%profile_presence%' from pg_proc where proname = 'current_friend_sessions' and pronamespace = 'public'::regnamespace) as "친구목록_새테이블";
```
익명 키로 `.../rest/v1/profiles?select=manual_status` 와 `?select=*` 가 `42501 permission denied` 를 돌려주는지, `?select=id,nickname` 은 되는지도 한 번 본다.

**아직 열린 탭이 잃는 것(새 빌드로 새로고침할 때까지):** 옛 클라이언트의 로그인 프로필 불러오기(→ 설정 화면으로 보내질 수 있음)·프로필 저장·관리자/ops 게이트, 그리고 숨은 사람의 옛 탭은 상태를 못 읽어 접속 표시로 돌아간다. 게임·친구 목록·공개 프로필·리더보드는 영향 없다.

**롤백(한 줄, 즉시):** `grant select on public.profiles to anon, authenticated;` — 컬럼 구멍이 다시 열린다. `profile_presence`·읽음 가드·초대 변경은 그대로 둬도 무해하다. 단 `profiles.manual_status` 를 다시 읽게 되돌리지 말 것 — 이 SQL 이후 상태를 바꾼 사람은 그 컬럼이 낡았다.

**남는 한계(본질적이라 막지 않은 것)**
- 방에 들어가면 그 방 사람들에게는 보인다(명단·멤버 카드). 상태 선택 메뉴 아래 한 줄로 고지했다.
- 리더보드 기록 시각, 내가 보낸 메시지·반응은 "그때 접속해 있었다" 는 흔적이다.
- 숨김 동안은 읽음 표시(DM `read_at`, 그룹 `last_read_at`)와 입력 중 표시를 보내지 않고, 메신저를 다시 보임으로 바꿀 때 읽음을 한꺼번에 처리한다. 그동안 안 읽음 배지는 남는다.
- **숨은 사람의 다른 탭·다른 기기**는 그 탭이 상태를 다시 읽을 때까지(최대 약 45초, 하트비트 주기) `lp_presence` 실시간 접속 목록에 남는다. 같은 브라우저의 다른 탭은 localStorage 신호로 즉시 따라온다. 서버가 편집할 수 없는 공개 브로드캐스트 채널이라 SQL 로는 못 막는다. 친구 목록·활동·초대·읽음은 서버가 즉시 막는다.
- 숨김은 **존재**를 가릴 뿐 **행동**은 가리지 않는다 — 보낸 메시지, 들어간 방, 제출한 점수는 상대에게 그대로 보인다.
- 프로필 직접 수정(닉네임·아바타·소개)은 여전히 `profiles` 행을 옮긴다. 보임/숨김과 무관한 행동이라 상태 신호가 아니다.
- 이 채널에 남는 것: 다른 기기의 옛 탭이 `lp_presence` 채널에 남아 있으면 최대 45초(하트비트 주기) 안에 새 상태를 따라온다. 이 채널은 누구나 접속할 수 있어, 숨지 않은 사람의 id 는 낯선 사람도 열거할 수 있다(숨은 사람은 아님).
- 숨은 친구에게 보낸 초대는 대기 중으로 남아 만료까지 응답이 없다(꺼진 친구와 같다). 숨은 사람이 보임으로 돌아오면 2분 안의 초대는 그때 뜰 수 있다.
- 운영자(`admin_list_users`)는 `last_seen_at`·이메일을 계속 본다(의도).
- 규칙: 앞으로 `profiles` 에 `select('*')` 를 쓰지 않는다. 내 행은 `get_my_profile()` / `_fetchProfile()` 로, 다른 사람은 공개 컬럼만 이름으로.
