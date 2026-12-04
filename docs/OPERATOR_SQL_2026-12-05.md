# 운영자 SQL 적용 순서 — 2026-12-05 (최종)

Supabase → SQL Editor 에 **아래 순서대로 한 파일씩** 붙여 넣고 Run. 전부 멱등(다시 돌려도 안전)이고 `begin/commit` 으로 감싸져 있어 중간에 실패하면 그 파일은 통째로 취소된다.
클라이언트는 **적용 전에도 후에도** 동작한다(없는 RPC·컬럼은 PGRST202/42883/42703 으로 보고 옛 동작으로 폴백). 배포 순서는 상관없다.

선행 조건(이미 적용돼 있어야 함): `2026-04-21-admin-rbac.sql`, `2026-12-04-player-battle-tags.sql`, `2026-12-04-friend-activity.sql`.
`schema.sql` 은 아래 네 파일을 합친 거울이다. 기존 DB 는 아래 파일을 순서대로 적용한다. (새 DB 에 `schema.sql` 을 통째로 돌리면 예전부터 있던 `reaction_attempts` 인덱스 오류 한 건에서 멈추므로 한 번에 실행하지 말 것.)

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

- **"오프라인 표시"는 직접 조회하면 드러난다.** `profiles` 는 누구나 SELECT 가능(`profiles_select_public using (true)`)이라 `manual_status`·`last_seen_at` 을 테이블에서 바로 읽을 수 있다(같은 이유로 `email` 도 클라이언트가 안 가져가기로 한 약속에만 기대고 있다). 이번 패스에서 컬럼 SELECT 권한은 **건드리지 않았다** — 사이트 곳곳의 `profiles.select('*')` 를 전수 점검하기 전에 막으면 화면이 깨진다. **후속 제안:** ① `select('*')` 전수 점검 ② 민감 컬럼(`email`·`manual_status`·`last_seen_at`·`banned_*`·`ban_reason`)을 `revoke select` 후 안전한 컬럼만 grant, 필요한 값은 SECURITY DEFINER RPC 로 ③ 친구에게만 상태를 주는 RPC 로 일원화.
- **DB 가 못 막는 것:** 게임 열기, 손님으로 방 참가, 방 안 채팅(방은 기기 단위 P2P). 채팅/멀티 정지는 로그인 계정 기능(DM·그룹·초대·친구 따라가기)만 제한한다.
- **예약어 비교는 작은 혼동 문자표**(키릴→라틴 20자, 라틴 악센트 제거)뿐이다. 숫자 `0/1` 치환, 뒤에 숫자·`_`·`-` 를 붙인 변형(`admin2`, `admin_`), 전체 유니코드 혼동 문자는 다루지 않는다.
- **클라이언트 미러:** `public/js/supabase-config.js` 의 `LP_NICK_FAMILIES` 는 서버의 결합 기호 상한(3개)을 아직 반영하지 않는다(서버가 최종 판정이라 안전, 안내 문구만 어긋날 수 있음).
- 운영자 SQL 에디터/service_role 로 직접 고치는 행은 가드를 지나간다(의도).
