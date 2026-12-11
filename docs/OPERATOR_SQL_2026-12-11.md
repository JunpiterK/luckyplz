# 운영자 SQL — 2026-12-11 (은하 개척 '성채전': 공유 세계)

**달라지는 것**
1. 은하 개척에 **주말 성채전의 서버**가 생긴다 — 네 연합이 성채 4곳(섹터 2~5)을 두고 토 00:00 ~ 일 22:00 에 점수를 쌓고, 일요일 22:00 에 서버가 한 번 판정한다. 표 13개(`szf_keep`, `szf_siege_*` — 읽기 비용을 묶는 어깨너머 표 `szf_siege_snap` 포함)와 함수만 추가하고 기존 표·함수는 건드리지 않는다.
2. 적용하지 않으면 허브는 지금처럼 기기 안 세계로 돈다. 로그인 없는 플레이는 그대로다(로그인 안 한 손님은 손님 몫에 점수가 한 사람으로 하루 6점까지 쌓이고, 로그인한 사람은 점수 RPC 로만 쓴다).
3. 판정은 **cron 없이** 첫 호출이 밀린 주까지 오래된 주부터 채운다(멱등·잠금).

## 적용 순서 (고정)
1. `supabase/migrations/2026-12-10-frontier-social.sql` 이 **먼저** 적용돼 있어야 한다(빛길). 없으면 이 파일이 맨 앞에서 그 파일 이름을 대며 멈춘다.
2. SQL Editor 에 `supabase/migrations/2026-12-11-frontier-siege.sql` 을 통째로 붙여 넣고 Run. 멱등(다시 돌려도 같음). `begin/commit` 이라 **끝의 자가 시험이 하나라도 틀리면 전체가 취소**되고 `szf-siege 자가 시험 실패: …` 문구가 나온다 — 그 문구를 알려 줄 것.
- 자가 시험은 가짜 계정 약 27개(선포·점수 7개 + 판정 구간 20개)로 선포·점수·한도·손님 몫·판정(일요일 22:00:00 경계)·늦은 쓰기 차단·보강·방어진·수령·성채 몫을 **모든 RPC 한 번 이상** 돌리고, 시험용 시계로 시간을 옮긴 뒤 **가짜 계정·성채전 표 행을 전부 되돌린다**(운영 행 없음 — 이 SQL 이 만든 표만 시험 중에 비웠다가 되돌아온다). 가짜 계정을 못 만드는 DB 면 멈추고 알린다(`select set_config('szf.allow_partial','on',false);` 로 부분 시험 허용 가능 — 그러면 `selftest_full` 이 false).
- **빛길 파일(12-10)을 이 파일 뒤에 다시 Run 해도 안전하다(2차 검토에서 고침 — 1차 때의 '다시 Run 하지 말 것' 경고는 폐기).** 빛길 파일의 권한 구간·자가 시험·맨 끝 확인 select 는 이제 자기 몫만 본다: 성채전 함수(`szf_siege_%`·`szf_keep_share`)와 표(`szf_keep`·`szf_siege_%`)는 건너뛰므로 성채전 권한을 걷지 않고, 두 파일의 자가 시험이 매번 통과한다. 건너뛰는 방식이라 빛길 파일에 새 함수가 생기면 자동으로 '걷는 쪽'(닫힌 쪽)에 든다. 이 파일을 다시 Run 해도 마찬가지다. 순서 `빛길→성채전`, `성채전→빛길`, `성채전×2`, `성채전→빛길→성채전→빛길`, `빛길→성채전→빛길×2→성채전×2→빛길` 모두 손님이 부를 수 있는 함수 = 빛길 4개(`szf_ping`·`szf_world`·`szf_dest_view`·`szf_lag_seconds`) + 성채전 2개(`szf_siege_view`·`szf_siege_guest`) 정확히 그대로임을 PGlite 와 진짜 Postgres 16 에서 확인했다.
- **다시 올릴 때는 호출이 뜸한 시각(새벽)에.** 올리는 동안 이 파일은 5초(`lock_timeout`) 안에 잠금을 못 얻으면 전체를 취소하고(데이터·가동 중인 호출은 그대로, 교착으로 호출이 죽지 않는다) `lock timeout` 오류가 난다 — 그때는 잠시 뒤 다시 Run. 이미 잠가 둔 표에는 다시 손대지 않고 자가 시험은 판정·어깨너머 표 잠금을 먼저 쥐므로, 올리는 몇 초 동안 쓰기·판정만 잠깐 줄을 선다(진짜 Postgres 에서 전황·손님·쓰기 호출 8 세션이 계속 오는 중에 6번 다시 올려 전부 통과, 교착 0).
- **빛길 파일(12-10)도 3차 검토에서 한 곳이 바뀌었다**(기회 청소가 남이 쥔 낡은 한도 행을 건너뛴다 — 쓰기 호출끼리 교착이 나던 것). 빛길 파일을 이미 올렸다면 **한 번 더 Run** 하면 반영된다(멱등, 성채전 권한은 안 걷는다). 아직 안 올렸다면 순서대로 올리면 된다.
- 사이트 쪽 코드는 이 SQL 과 순서 무관하게 배포해도 된다.

## 기대 출력
맨 끝 select 가 **한 행**: `selftest` = `ok N checks (full)`, 나머지 `selftest_full · funcs_ok · tables_rls · anon_ok · anon_locked` 가 전부 true. 하나라도 false/null 이면 알려 줄 것.

## 확인 쿼리 (하나씩 따로 Run)
**확인 1 — 손님이 전황을 읽고 단계가 맞다**
```sql
do $$
declare v jsonb;
begin
    set local role anon;
    v := public.szf_siege_view();
    reset role;
    if jsonb_array_length(v -> 'keeps') <> 4 or (v ->> 'v')::int <> 1
       or v ->> 'phase' not in ('peace', 'siege', 'judged')
       or (v ->> 'week')::int <> floor(((floor((extract(epoch from now()) + 32400) / 86400)::int) - 20458) / 7.0)::int then
        raise exception 'siege 확인 1 실패: %', v;
    end if;
end $$;
select 'siege 확인 1 통과' as result;
```
(날짜가 어긋나면 시험용 시계가 켜져 있다는 뜻: `update public.szf_clock set t = null;`)

**확인 2 — 표 13개 RLS·직접 권한 0, 손님에게 열린 성채전 함수는 정확히 2개**
```sql
do $$
declare t int; r int; priv int; anon_fn text;
begin
    select count(*), count(*) filter (where c.relrowsecurity) into t, r from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (c.relname = 'szf_keep' or c.relname like 'szf\_siege\_%');
    select count(*) into priv from information_schema.role_table_grants
     where table_schema = 'public' and (table_name = 'szf_keep' or table_name like 'szf\_siege\_%') and grantee in ('anon', 'authenticated', 'PUBLIC');
    select string_agg(proname, ',' order by proname) into anon_fn from pg_proc
     where pronamespace = 'public'::regnamespace and (proname like 'szf\_siege\_%' or proname = 'szf_keep_share') and has_function_privilege('anon', oid, 'execute');
    if t <> 13 or r <> 13 or priv <> 0 or anon_fn is distinct from 'szf_siege_guest,szf_siege_view' then
        raise exception 'siege 확인 2 실패: 표 %/% · 직접권한 % · 손님 열림 %', t, r, priv, anon_fn;
    end if;
end $$;
select 'siege 확인 2 통과' as result;
```

**확인 3 — 실제 호출 1건(로그인 사용자 쪽)**: 사이트에서 은하 개척 > 성채전 화면을 열어 전황이 보이면 읽기 경로가 산 것이다. 점수 쓰기는 토요일 00:00 이후에만 열리니(평시는 `szf:not_window`) 첫 주말에 한 번 점수를 적고 `select count(*) from public.szf_siege_pts;` 가 늘었는지 본다.

## 알아 둘 것
- **끄기(데이터는 두고 기능만 닫기)**:
```sql
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'szf\_siege\_%' or p.proname = 'szf_keep_share') loop
    execute format('revoke execute on function %s from anon, authenticated', f.sig); end loop; end $$;
```
다시 켜려면 이 파일을 한 번 더 Run — 성채전만 열린다. 빛길 문서의 '끄기'를 썼다면 빛길도 닫혀 있으니 **12-10 → 12-11 순서로 파일 둘 다 Run**(12-10 만 Run 하면 성채전은 닫힌 채다). 열렸는지는 아래 확인 2 와 빛길 확인 3 으로 본다(닫혀 있으면 `손님 열림 <NULL>` 로 실패한다).
- **되돌리기(완전 삭제, 데이터 소실)** — 성채전만 지운다(빛길은 그대로 남고 빛길 확인 1~3 이 계속 통과한다). 빛길까지 지우려면 **이 블록을 먼저** Run 한 뒤 빛길 문서의 '되돌리기'를 Run — 성채전 표가 남아 있으면 그 블록은 아무것도 지우지 않고 멈춘다.
```sql
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'szf\_siege\_%' or p.proname = 'szf_keep_share') loop
    execute format('drop function if exists %s cascade', f.sig); end loop;
  for f in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (c.relname = 'szf_keep' or c.relname like 'szf\_siege\_%') loop
    execute format('drop table if exists public.%I cascade', f.relname); end loop; end $$;
```
- 빛길 문서의 '확인 3'(표 20개·손님 함수 4개)은 이 파일 적용 뒤에도 그대로 맞는다(성채전 몫을 안 센다). 성채전 쪽은 이 문서의 확인 2.
- **서버가 막지 못하는 것(명예제)**: 점수는 클라이언트가 보고한다. 서버는 한도(하루 24·주말 48·신규 계정 절반·손님 몫 하루 6점)와 연합·날짜·목표를 정하고 시간 창을 지키지만, 비행·함대전의 실제 결과를 검증하지는 못한다. 사람이 한두 명뿐인 연합은 한 계정의 조작에 방어할 수 없다(한 계정의 최대 기여가 한도로 묶일 뿐이다).
- **손님 몫**: 로그인 안 한 사람(anon 역할)만 부를 수 있고(로그인한 사람은 `permission denied`, 신원이 실려 오면 `szf:forbidden`), 칸(그 주·날짜·섹터·연합·편)마다 **하루 6점 · 주말 12점**을 넘지 못하며 한 사람으로 센다(20 세션이 같은 칸에 동시에 적어도 6점 — 진짜 Postgres 로 확인). 익명 호출을 여러 번 나눠 몫을 늘리는 건 서버가 막을 수 없다(명예제). 가림 구간(일 12:00~판정)과 0점 호출에서는 응답의 `pot` 이 `null` 이라 남은 몫을 알려 주지 않는다.
- **보강·선포 표도 명예제**: 보강(fort)은 연합원이면 누구나 비용 없이 채울 수 있고, 선포 표는 던진 시점의 연합원 표로 센다(나중에 떠나도 그 표는 남는다). 정지된 계정의 표·점수는 선포·판정에서 빠진다.
- **전황 읽기 비용(2차 검토)**: `szf_siege_view` 는 호출마다 점수 행을 다 세지 않는다. 무거운 숫자(여덟 기둥의 합·임시 목표·지원 요청 연합)는 한 줄짜리 표 `szf_siege_snap` 에 담아 **15초**(`ttl_ms`, 0~60000) 동안 재사용한다 — 낡은 표를 처음 발견한 호출 하나만(`pg_try_advisory_xact_lock`) 새로 만들고 나머지는 기다리지 않는다. 15초인 이유: 이미 일부러 두는 지연(먼 성채 하루·판정 10분)보다 훨씬 짧고, 분당 최대 4번만 센다. 판정·목표 얼리기는 같은 트랜잭션에서 표를 무효로 만든다. 가림(일요일 정오·빛이 오는 중·연합별)과 내 점수·성채지기 닉네임·정지/오프라인 가림은 표에 굽지 않고 읽을 때 매번 씌우므로 **새로 정지·오프라인이 된 성채지기는 즉시 가려진다**(공유 막대에 새로 정지된 계정의 점수가 빠지는 것만 최대 15초 늦다). 내 연합 막대도 최대 15초 늦다. 표를 끄고 싶으면 `update public.szf_siege_snap set ttl_ms = 0;`(매번 새로 센다 = 1차 때와 같음). 표는 아무도 직접 못 읽는다(RLS · 권한 0).
- **'빛의 지연'은 기밀 장치가 아니다(3차 검토)**: 먼 섹터 숫자를 어제 것으로 보이게 하는 기준은 계정이 스스로 알린 섹터(`szf_pilots.sec`, 빛길 `szf_me_sync`)다. 계정이 자기 섹터를 목표 섹터로 알리면 남의 연합의 그날 숫자·판정 결과를 몇 분 일찍 볼 수 있다. 판정 결과 자체와 일요일 12:00 가림은 영향이 없다. 정직하게 부르는 사람에게만 맞는 연출로 둔다(명예제).
- **전황 호출 빈도**: 손님 호출은 따뜻한 표에서도 호출당 서버 계산 약 2.5 ms(진짜 Postgres 16, 계정 2000, 16 연결에서 초당 약 560 호출)다. 허브는 전황을 **15~30초보다 자주 부르지 말고**, 공개 배포가 커지면 `/api` 앞단(Cloudflare 캐시·속도 제한 규칙)에서 손님 호출을 묶는 것을 권한다. 이 SQL 은 호출 속도 제한이 없다(손님 함수는 칸 한도뿐).
- 성채지기는 닉네임만 보이고(계정 id 없음), 정지·오프라인 표시 계정은 가려진다. 신고·제재는 빛길의 `ops` 큐를 쓴다.
- 판정은 일요일 22:00:00 에 정해지며 그 뒤 쓰기는 `szf:closed`. 일요일 12:00 부터 판정 전까지 남의 연합 숫자는 서버가 `null` 로 가린다.

## 개인정보 방침에 넣을 것 (이 기능이 저장하는 것)
계정 id(`auth.users`)에 묶여 저장되며 계정을 지우면 함께 지워진다(`on delete cascade`, 성채지기 칸만 비워짐). 이메일·IP·위치·접속 시각은 저장하지 않고, 성채지기 닉네임도 복사하지 않고 보여 줄 때 `profiles` 에서 읽는다. 보관 기간은 판정·쓰기 호출의 기회 청소가 지운다(`pg_cron` 불필요).

| 저장 | 내용 | 얼마나 |
|---|---|---|
| 점수 | (주, 성채 섹터, 연합, 공격/수비 편, 계정, 날짜)별 점수 | 약 4주 |
| 개인 한도·비축 | 계정·주·날짜별 연합, 낸 점수, 함대·비행 수, 비축·수송대 점수 | 8주 |
| 선포 표·실시간 보고 | (주, 계정, 연합, 고른 성채) · (주, 날짜, 방 코드의 해시, 계정, 승패, 짝이 된 계정) | 8주 |
| 보강·목표·손님 몫·판정 상태 | 주·섹터·연합별 합계 — 계정 없음(손님 몫은 칸별 점수만) | 8주 |
| 판정 결과·수령 | 주·성채별 결과(옛·새 주인, 성채지기 계정 id, 합계), 포드를 받은 (주, 계정) | 13주 |
| 성채 몫 수령일 | 계정별 마지막으로 받은 날짜 | 60일 |
| 성채 현황 | 4곳의 현재 주인 연합·성채지기 계정 id·방어진 | 다음 판정까지(항상 4행) |
| 전황 어깨너머 표 | 숫자 합계 한 행(계정 없음) | 15초 재사용 |

## 어디까지 확인했나
- **진짜 Postgres 16.16**(docker `postgres:16-alpine`, `scripts/frontier/siege-sql-pg.test.mjs`)에서: 두 파일을 두 번씩 올리고 자가 시험 통과(자가 시험의 검사 수는 판마다 달라진다 — 맨 끝의 `ok N checks (full)` 에서 `(full)` 이 붙었는지가 중요하다. 2026-12-11 기준 빛길 111 · 성채전 131) · 올리는 순서 5가지(위) · 판정 시각 직후 8 세션 동시 첫 호출(각 주 한 번만 판정, 한 세션이 부른 것과 결과 동일) · 쓰기 16개가 판정과 겹치는 늦은 쓰기 문(커밋된 점수 행이 판정에서 빠지지 않음, 늦은 호출은 `szf:closed`) · 실시간 짝 경쟁 50 라운드(승자는 라운드마다 정확히 한 번 짝) · 같은 계정 10 동시 호출 18계정(하루·주말 한도·함대 칸·비축·수송대 안 넘음) · 손님 20 세션 동시(칸당 하루 6점) · 16 세션 20초 소크(판정 경계를 넘고 교착·직렬화 실패 0, 표 새로 만들기는 이유 없이 15초 안에 반복되지 않음) · 기회 청소를 매 호출 켠 16 세션 소크(교착 0 — 고치기 전에는 쓰기 약 2,000건에 한 번꼴로 호출이 죽었다) · 같은 두 계정이 두 방에서 동시에 짝이 되려는 경쟁(하루 한 번만) · 8 세션이 부르는 동안 6번 다시 올리기(교착 0, 자가 시험 통과). 규칙을 하나씩 빼는 변이는 전부 이 시험이 잡는다(잠금·경쟁 규칙은 진짜 Postgres 쪽, 판정·한도 규칙은 PGlite 쪽 변이표). 마지막 전체 실행(2026-12-11, 빛길에 `szf_hs_peek`·`szf_keys` 가 들어온 뒤): PGlite 22건(성채전 21 + 허브 연결 1) · 진짜 Postgres 17건 · 빛길 82건 전부 통과, 진짜 Postgres 에서도 빛길 자가 시험 111 · 성채전 131, 시험용 컨테이너는 남지 않았다. 두 시험 파일의 '로그인 사용자 함수 목록'에는 `szf_hs_peek` 이 들어 있고 표 수는 빛길 20 · 성채전까지 33 이다.
- **PGlite 와 달리 진짜 Postgres 에서만 드러나는 것**: 어깨너머 표의 '만드는 도중의 무효화'·'잠금 뒤 재확인'·'만드는 호출 하나'(연결이 하나인 PGlite 로는 갈라 볼 수 없다), 방 잠금과 손님 몫 행 잠금.
- **확인하지 못한 것**: Supabase 의 실제 프로젝트(PostgREST 역할 전환·`auth.uid()` 의 JWT 경로·풀러 트랜잭션 모드·실제 `profiles` 열), Postgres 16 외의 버전, 실제 시계로 일요일 22:00 을 넘기는 순간(시험은 가짜 시계 `szf_clock` 으로 정한 시각에서 동시 호출을 겹쳤다), 사람 수천 명 규모의 실제 부하, 클라이언트(허브)와 맞물린 흐름. 운영 DB 에 적용한 뒤 **방문 1건과 전황 호출 1건이 실제로 되는지** 사이트에서 한 번 열어 볼 것.
