# 운영자 SQL — 2026-12-07 (상황판 행동 신호)

**달라지는 것**
1. 방문 기록에 페이지마다 **조작 횟수·첫 조작까지 시간·유효 시간(보이고 조작·이벤트가 180초 안)·손 댄 시간(조작 후 10초 안)·조작 묶음 수·초대 방 표식**이 붙는다. 화면에 켜 둔 시간과 실제로 만진 시간을 가를 수 있게 된다.
2. 운영자 표시 표(`lp_ops_tags`)가 생긴다 — 내 기기·아는 사람·확인된 사람을 방문자(vid)·통신사(org) 단위로 표시(관리자 로그인만 쓰기, 읽기 키로는 읽기만).
3. 옛 행은 새 칸이 비어 있다(null = 신호 없음). 새 신호는 SQL 적용과 새 코드 배포가 **둘 다** 된 뒤의 방문부터 쌓인다.

## 적용
Supabase → SQL Editor 에 `supabase/migrations/2026-12-07-ops-behavior.sql` 을 통째로 붙여 넣고 Run. 멱등(다시 돌려도 같음), `begin/commit` 으로 감싸 실패하면 통째로 취소.
선행: `2026-11-12-ops-stats.sql`(필수). `2026-12-06-security-hardening.sql` 의 수집 열쇠·예산은 이 파일이 그대로 유지한다.

**순서는 무관하다(코드 배포 먼저 / SQL 먼저).**
- 배포가 먼저: 서버 함수가 새 필드를 보내지만 DB 는 모른 채 무시한다(수집 정상). 새 칸은 비어 있고 화면은 지금과 같다.
- SQL 이 먼저: 새 칸은 있으나 옛 코드가 신호를 안 보내 비어 있다. 화면은 지금과 같다.
- `2026-11-12-ops-stats.sql`·`2026-12-06-security-hardening.sql` 도 같은 정의로 고쳐 두었다 — 어느 것을 나중에 다시 돌려도 새 칸과 함수를 잃지 않는다.

## 기대 출력
맨 끝 select 가 **한 행**, 다섯 값이 전부 `true`:
`cols_ok · funcs_ok · ingest_key_check · ingest_behavior · tags_rls`. 하나라도 `false`/null 이면 알려 줄 것.

## 알아 둘 것
- `lp_ops_tag_set('vid', <uuid>, 'me')` 는 그 방문자의 **지난 방문 행의 `me` 도 true 로 고친다.** 표시를 지워도 `me` 는 되돌아가지 않는다(필요하면 `update public.lp_hits set me=false where vid='…'` 를 직접).
- 새 수집은 `me` 표시가 있는 방문자를 자동으로 `me=true` 로 저장한다.

## 되돌리기
새 칸과 표는 그대로 두어도 무해하다. 코드만 되돌리면(옛 lpTrack.js·p.js) 새 칸에 값이 안 들어올 뿐 수집은 그대로 된다. **보통은 여기서 끝낸다.**

칸까지 지우려면 반드시 이 순서로 한다. 순서를 바꾸면 수집 함수가 없는 칸을 찾다 실패해 **통계 수집이 멈춘다.**
1. git 에서 이 변경 이전의 `2026-11-12-ops-stats.sql` 과 `2026-12-06-security-hardening.sql` 을 꺼내 차례로 다시 돌린다. 옛 `lp_stat_ingest`·`lp_ops_sessions`·`lp_ops_read` 로 되돌아간다.
2. 그 뒤에 아래를 돌린다(신호 데이터가 사라진다).
```sql
begin;
drop function if exists public.lp_ops_tag_set(text, text, text, text);
drop function if exists public.lp_ops_tags();
drop table if exists public.lp_ops_tags;
alter table public.lp_hits drop column if exists wat, drop column if exists act, drop column if exists inp,
    drop column if exists fi, drop column if exists rd, drop column if exists rm;
commit;
```

## 개인정보
수집하는 것은 **횟수·시간·초대 방 코드의 해시 8자**뿐이다. 입력한 내용·좌표·방 코드 원문은 보내지도 저장하지도 않는다.
