# 운영자 SQL — 2026-12-17 (라이브 퀴즈 '내 문제')

**달라지는 것**
1. 로그인한 진행자가 **자기 계정에 문제 세트를 만들어 두고**(질문·보기·정답·해설), 방을 열 때 `안 씀 / 섞기 / 내 문제만` 으로 쓴다. 세트는 만든 사람만 읽고 고친다.
2. 표 2개(`qlive_sets`·`qlive_set_rate`)와 함수 5개(`qset_list`·`qset_get`·`qset_save`·`qset_delete`·`qset_used`)만 **추가**한다. 방·진행 엔진(`qlive_*`)은 한 줄도 바꾸지 않는다 — 방을 열 때 진행자 브라우저가 세트를 읽어 기존 `qlive_create` 에 문제를 넘긴다.
3. **적용 전에도 사이트는 정상이다.** 로그인한 사람의 '내 문제' 줄이 "준비 중" 한 줄로 보일 뿐, 행사·주제별·혼자 풀기는 그대로 돈다. 사이트 코드와 이 SQL 은 순서 무관.

## 적용
SQL Editor 에 `supabase/migrations/2026-12-17-quiz-sets.sql` 을 통째로 붙여 넣고 Run. 멱등(다시 돌려도 같음). `begin/commit` 이라 끝의 자가 시험이 하나라도 틀리면 **전체가 취소**되고 `qset 자가 시험 실패: …` 문구가 나온다 — 그 문구를 알려 줄 것.
- 자가 시험은 가짜 계정 2개로 저장·충돌·한도·남의 세트 차단·정지 계정·권한을 전부 돌려 보고 **만든 행을 모두 되돌린다**(운영 행 없음).

## 기대 출력
맨 끝 select 가 **한 행**: `selftest` = `ok N checks (full)`, 나머지 `selftest_full · funcs_ok · tables_rls · anon_locked · auth_open` 가 전부 true. 하나라도 false/null 이면 알려 줄 것.

## 확인 쿼리 (하나씩 따로 Run)
**확인 1 — 표 직접 권한 0 · 손님 차단 · 로그인 사용자만 실행**
```sql
select
  (select count(*) from information_schema.role_table_grants
    where table_schema = 'public' and table_name in ('qlive_sets', 'qlive_set_rate')
      and grantee in ('anon', 'authenticated', 'PUBLIC')) = 0 as no_table_grants,
  not has_function_privilege('anon', 'public.qset_list()', 'execute')                 as anon_blocked,
  has_function_privilege('authenticated', 'public.qset_save(uuid,int,text,jsonb)', 'execute') as auth_ok,
  not has_function_privilege('authenticated', 'public._qset_norm(jsonb)', 'execute')  as internal_hidden;
```
네 칸 모두 true.

**확인 2 — 실제 사용 1건**: 사이트에서 로그인 → 라이브 퀴즈 → 퀴즈 진행하기 → `✏️ 내 문제` 의 `＋ 새로 만들기` → 문제 하나 쓰고 `완료`. 그다음
```sql
select count(*) as sets, max(updated_at) as last_save from public.qlive_sets;
```
이 1 이상이면 저장 경로가 살아 있다.

## 알아 둘 것
- **세트 내용은 운영자도 이 표로만 본다** — 개인정보처럼 다룰 것(사내 퀴즈에 이름·직급이 들어갈 수 있다). 계정을 지우면 세트도 같이 지워진다(`on delete cascade`).
- 한도: 계정당 세트 50개 · 세트당 60문제(방 한도와 같다) · 질문 240자 · 보기 80자 · 해설 240자 · 쓰기 분당 40회. 정지된 계정(`is_active()` 가 false)은 **저장만** `banned` 로 막힌다 — 자기 세트를 보고 지우는 것은 된다(자기 데이터를 지울 수 있게).
- **끄기(데이터는 두고 기능만 닫기)**:
  ```sql
  drop function if exists public.qset_list(), public.qset_get(uuid), public.qset_save(uuid, int, text, jsonb),
      public.qset_delete(uuid), public.qset_used(uuid);
  notify pgrst, 'reload schema';
  ```
  표(세트 데이터)는 그대로 남는다. 사이트의 '내 문제' 줄은 "준비 중" 으로 돌아가고 나머지 퀴즈는 그대로. 다시 켜려면 이 SQL 파일을 한 번 더 Run.
  (`revoke execute` 로 끄지 말 것 — 권한 거부는 사이트가 '로그인 필요'로 읽어 로그인한 사람에게 로그인 단추가 뜬다.)
- **완전히 되돌리기(세트 데이터까지 삭제 — 되돌릴 수 없음)**:
  ```sql
  drop function if exists public.qset_list(), public.qset_get(uuid), public.qset_save(uuid, int, text, jsonb),
      public.qset_delete(uuid), public.qset_used(uuid), public._qset_rate(uuid), public._qset_banned(),
      public._qset_norm(jsonb), public._qset_txt(text, boolean);
  drop table if exists public.qlive_set_rate, public.qlive_sets;
  ```
