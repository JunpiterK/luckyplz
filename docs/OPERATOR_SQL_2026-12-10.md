# 운영자 SQL — 2026-12-10 (은하 개척 '빛길': 사람끼리의 교류)

**달라지는 것**
1. 스페이스-Z 은하 개척(`/games/frontier/`)에 **악수로 맺는 링크 · 빛 우편(응원·보급 포드) · 목적지 표지 · 세계 전선(연합별 하루 집계, 28일 시즌)** 의 서버가 생긴다. 서버 표 20개(`szf_*`)와 함수만 추가하고 기존 표·함수는 건드리지 않는다. 단 `public.friendships`(차단 표)가 있으면 거기에 **차단하는 순간 링크·대기 우편을 지우는 트리거 1개**(`szf_on_block`)를 건다.
2. 이 SQL 을 **적용하지 않으면** 게임은 그대로 돌고 정거장(실시간)·도전장만 보인다. 적용해도 로그인 없는 플레이는 그대로다(로그인은 악수·우편·표지·기여에만).

## 적용
Supabase → SQL Editor 에 `supabase/migrations/2026-12-10-frontier-social.sql` 을 통째로 붙여 넣고 Run. 멱등(다시 돌려도 같음). `begin/commit` 으로 감싸 있어 **끝의 자가 시험이 하나라도 틀리면 전체가 취소**되고 예외 문구(`szf 자가 시험 실패: …`)가 나온다 — 그 문구를 알려 줄 것.
- 선행 파일 없음. `is_mp_suspended`(멀티 정지)·`friendships`(차단)·`profiles.banned_at`(계정 정지)은 **있으면 쓰고 없으면 건너뛴다**(실행할 때 확인).
- 자가 시험은 가짜 계정 5개로 악수(틀린 코드 한도 포함)→길 밝히기→이름 조회→우편(지연 시각·쌍당 한도)→포드 한도→표지·감사(글 바꾸기로 불리기 방지)→세계 전선(순위 가중 합)→링크 끊기→차단(트리거)→시즌 마감→정지 계정까지 **모든 RPC 를 한 번 이상, 그리고 `anon`/`authenticated` 역할로 바꿔 실제 권한까지** 돌린 뒤 **가짜 계정·표 행을 전부 되돌린다**(남는 것 없음). 사이트 쪽 코드는 이 SQL 과 순서 무관하게 배포해도 된다.
- **가짜 계정을 못 만드는 DB(가입 트리거·제약 때문)면 적용이 멈추고** `szf 자가 시험 실패: 가짜 계정을 만들 수 없어 …` 가 나온다 — 실제 흐름을 시험하지 못한 채 켜지 않으려는 것이다. 그 문구를 알려 주면 된다. 부분 시험만으로 적용하려면 먼저 `select set_config('szf.allow_partial', 'on', false);` 를 같은 세션에서 Run 한 뒤 파일을 Run (그러면 아래 `selftest_full` 이 false 로 나온다).

- **기기 키·미리 보기·감사 개수(2026-12-11 보안 검토 반영 — 아직 적용 전이라 같은 파일에 들어갔다)**
  1. **기기마다 키가 하나.** 한 계정이 키를 최대 4개(폰·PC 등) 가질 수 있어, 폰과 PC 로 번갈아 들어와도 서로의 키를 덮어쓰지 않고 다른 사람이 두 기기의 방송을 모두 검증한다(`szf_keys` 표, `szf_names`·`szf_links` 의 `pks`). 하루에 새 키는 5개까지이고, 이미 올린 키를 다시 올리는 것은 세지 않으며, 5개째부터는 가장 오래 안 쓴 키가 밀려난다. **한 키는 한 계정에만** 속한다(남이 가진 키를 올리면 `szf:key_taken`) — 잡아 둔 방송을 남의 이름으로 바꿔 쓰는 것을 막는다. 키는 표준 모양(87번째 글자 `AEIMQUYcgkosw048`, 88번째는 `=` 뿐)만 받는다 — 끝 글자만 다른 별칭 표기로 남의 키를 올리는 길을 막는다. 보이는 키 순서는 '새 키를 올린 순서'라 접속할 때마다 바뀌지 않는다(남이 접속 기기를 엿보지 못하게). 한 브라우저에서 계정을 바꿔 쓰거나 기기가 5대 이상이면 `key_taken`·`key_limit` 이 날 수 있는 것은 설계상 예상된 동작이다(클라이언트가 새 키를 만들어 다시 올린다). 밀려난 키는 다른 계정이 올릴 수 있다(받아들인 한계).
  2. **악수 미리 보기(`szf_hs_peek`).** 링크를 만들기 전에 "누가 보낸 초대인지"(닉네임·연합·조종사)를 보여 준다. 코드를 쓰지도 링크를 만들지도 않고, 틀린 코드는 악수와 같은 횟수(10분 20번)에 세어 추측 기회가 늘지 않으며, 남에게 지정된 코드·차단·정지는 틀린 코드처럼 답한다.
  3. **감사 개수.** `szf_mail_box` 가 대기 중인 감사 수(`thanks`)와 오늘 더 받을 수 있는 수(`thanks_left`)를 알려 주어, 화면이 '감사 n' 칩을 보여 주고 누를 때 받게 할 수 있다(받기 규칙은 그대로).
  이 파일을 이미 한 번 올렸다면 **한 번 더 Run** 하면 반영된다. 예전에 한 계정이 한 키를 올려 둔 기록은 새 표로 옮겨지고(같은 키를 두 계정이 올려 둔 옛 기록이 있으면 먼저 올린 쪽만 갖는다), 함수·표가 늘어 아래 확인 3 의 숫자가 표 20개·함수 49개 이상으로 바뀌었다.
- **달라진 한 줄(적용 전에 반영됨)**: 하루는 통제 시간(한국 시간 고정, 서머타임 없음) 자정에, 주는 월요일에, 시즌은 4주마다 바뀐다(성채전과 같은 시계). 이 파일에는 정거장 방송 서명용 기기 키(`szf_key_set`), 지정 악수(`szf_hs_offer(p_to)`), 차단 인식 이름 조회, 연합 변경 규칙(첫 변경 무료·그 뒤 시즌당 1회·다음 월요일부터), `szf_ping` 의 `now_ms`·`susp` 가 들어 있다.

## 기대 출력
맨 끝 select 가 **한 행**:

| selftest | selftest_full | funcs_ok | tables_rls | anon_locked | world_open |
|---|---|---|---|---|---|
| `ok N checks (full)` | true | true | true | true | true |

- **성공 = `selftest` 가 `(full)` 로 끝나고 `selftest_full` 이 true.** N 은 환경에 따라 다르다(`profiles.banned_at`·`friendships`·역할 전환 가능 여부에 따라 시험 수가 달라짐).
- `selftest_full` 이 false(`ok N checks (no fake users: …)`)면 위의 부분 시험 허락을 켜고 돌린 것이다 — 실제 흐름은 시험되지 않았으니 아래 확인 2·3 을 꼭 돌리고, 가능하면 이유를 알려 줄 것.
- true 가 하나라도 false/null 이면 알려 줄 것.

## 확인 쿼리 4개 (1~3 은 하나씩 따로 Run — 틀리면 빨간 오류로 멈춘다. 4 는 사이트에서 한 번 열어 본 뒤)
**확인 1 — 손님이 세계 전선을 읽고, 날짜·지연표·목적지 표가 맞다**
```sql
do $$
declare w jsonb; p jsonb;
begin
    set local role anon;
    w := public.szf_world(); p := public.szf_ping();
    reset role;
    if jsonb_array_length(w -> 'secs') <> 8
       or (w ->> 'day')::int <> floor((extract(epoch from now()) + 32400) / 86400)::int
       or (w ->> 'season')::int <> floor(floor(((w ->> 'day')::int - 20458) / 7.0) / 4.0)::int
       or public.szf_lag_seconds(1, 4) <> 1800 or public.szf_lag_seconds(8, 1) <> 21600
       or public.szf_dest_sec('m47') <> 8 or public.szf_dest_sec('m06') <> 1
       or (p ->> 'v')::int <> 1 or p -> 'uid' <> 'null'::jsonb then
        raise exception 'szf 확인 1 실패: %', w;
    end if;
end $$;
select 'szf 확인 1 통과' as result;
```
(날짜가 어긋나면 시험용 시계 `szf_clock.t` 가 null 이 아니라는 뜻이다: `update public.szf_clock set t = null;`)

**확인 2 — 손님·로그인 사용자가 표를 직접 못 읽고, 로그인이 필요한 함수는 손님에게 닫혀 있다**
```sql
do $$
declare bad text := '';
begin
    set local role anon;
    begin perform public.szf_mail_box();   bad := bad || ' anon:우편함';   exception when others then if sqlstate <> '42501' then bad := bad || ' anon:우편함(' || sqlstate || ')'; end if; end;
    begin perform public.szf_hs_offer();   bad := bad || ' anon:악수제안'; exception when others then if sqlstate <> '42501' then bad := bad || ' anon:악수제안(' || sqlstate || ')'; end if; end;
    begin perform count(*) from public.szf_mail; bad := bad || ' anon:표직접읽기'; exception when others then if sqlstate <> '42501' then bad := bad || ' anon:표(' || sqlstate || ')'; end if; end;
    set local role authenticated;
    begin perform count(*) from public.szf_links; bad := bad || ' auth:표직접읽기'; exception when others then if sqlstate <> '42501' then bad := bad || ' auth:표(' || sqlstate || ')'; end if; end;
    begin perform public.szf_now();        bad := bad || ' auth:내부함수'; exception when others then if sqlstate <> '42501' then bad := bad || ' auth:내부함수(' || sqlstate || ')'; end if; end;
    reset role;
    if bad <> '' then raise exception 'szf 확인 2 실패:%', bad; end if;
end $$;
select 'szf 확인 2 통과' as result;
```

**확인 3 — 표 20개 모두 RLS·정책 0개·직접 권한 0, 함수 중 손님에게 열린 것은 정확히 4개(ping·world·dest_view·lag_seconds)**
(성채전 파일(12-11)이 이미 올라가 있어도 맞는다 — 아래 쿼리는 성채전 몫 `szf_keep`·`szf_siege_%` 표와 `szf_siege_%`·`szf_keep_share` 함수를 세지 않는다. 그쪽 확인은 12-11 문서의 확인 2.)
```sql
do $$
declare t int; r int; pol int; priv int; fn int; anon_fn text;
begin
    select count(*), count(*) filter (where c.relrowsecurity) into t, r
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'szf\_%'
       and c.relname <> 'szf_keep' and c.relname not like 'szf\_siege\_%';
    select count(*) into pol from pg_policies where schemaname = 'public' and tablename like 'szf\_%' and tablename <> 'szf_keep' and tablename not like 'szf\_siege\_%';
    select count(*) into priv from information_schema.role_table_grants
     where table_schema = 'public' and table_name like 'szf\_%' and table_name <> 'szf_keep' and table_name not like 'szf\_siege\_%' and grantee in ('anon', 'authenticated', 'PUBLIC');
    select count(*) into fn from pg_proc where pronamespace = 'public'::regnamespace and proname like 'szf\_%' and proname not like 'szf\_siege\_%' and proname <> 'szf_keep_share';
    select string_agg(proname, ',' order by proname) into anon_fn from pg_proc
     where pronamespace = 'public'::regnamespace and proname like 'szf\_%' and proname not like 'szf\_siege\_%' and proname <> 'szf_keep_share' and has_function_privilege('anon', oid, 'execute');
    if t <> 20 or r <> 20 or pol <> 0 or priv <> 0 or fn < 49
       or anon_fn is distinct from 'szf_dest_view,szf_lag_seconds,szf_ping,szf_world' then
        raise exception 'szf 확인 3 실패: 표 %/% RLS % · 정책 % · 직접권한 % · 함수 % · 손님 열림 %', t, r, r, pol, priv, fn, anon_fn;
    end if;
end $$;
select 'szf 확인 3 통과' as result;
```

**확인 4 — 실제 호출 1건(사이트 → 로그인 토큰 경로)**: 위 1~3 은 편집기 안에서 역할만 바꿔 도는 것이라 사이트가 실제로 쓰는 경로(PostgREST + 로그인 토큰)를 지나지 않는다. 적용 뒤 한 번은 사이트에서 직접 부른다.
1. 사이트에 로그인한 채 `/games/frontier/` > **정거장** 탭을 열고 10초쯤 둔다(이때 허브가 `szf_ping` 으로 로그인 여부를 묻고, 이어 `szf_me_sync` 로 내 조종사 행을 서버에 올린다).
2. 아래를 Run (`내 닉네임` 만 바꿈). 한 행이 나오고 **`pilot_rows` = 1, `calls_10min` = 1** 이어야 한다.
```sql
select (select count(*) from public.szf_pilots z where z.uid = p.id) as pilot_rows,
       (select count(*) from public.szf_rate r where r.uid = p.id and r.win >= floor(extract(epoch from now()) / 60) - 10) as calls_10min
  from public.profiles p where p.nickname = '내 닉네임';
```
실패하면(행이 없거나 0) 사이트에서는 정거장이 '서버 꺼짐' 모습(사슬·우편·세계 전선 없음)으로 보일 뿐 아무것도 깨지지 않는다 — 알려 줄 것.

## 알아 둘 것
- **이 파일을 성채전 파일(12-11) 뒤에 다시 Run 해도 된다(2026-12-11 2차 검토 뒤).** 이 파일의 권한 구간과 자가 시험은 자기 몫만 본다(성채전 함수 `szf_siege_%`·`szf_keep_share` 와 표 `szf_keep`·`szf_siege_%` 는 건너뜀) — 그래서 성채전 권한을 걷지 않는다. PGlite 와 진짜 Postgres 16 에서 순서를 바꿔 가며 확인했다. 아래 '끄기'는 이름이 `szf_%` 라 성채전 함수까지 닫는다(다시 켜는 법은 그 항목). '되돌리기'는 성채전 표가 남아 있으면 아무것도 지우지 않고 멈춘다 — 성채전만 따로 다루려면 12-11 문서를 보라.
- **끄기 — 데이터는 두고 기능만 닫기**: 아래를 Run 하면 `szf_` 함수를 **전부** 닫는다 — 12-11 을 올렸다면 성채전 함수까지. 클라이언트가 호출할 때마다 권한 오류(`42501`)를 받는다. 허브는 접속 확인(`szf_ping`)이 이 오류로 실패하면 'SQL 없음'과 같게 취급해 사회·성채전 화면을 조용히 숨기고 30분 동안 다시 묻지 않는다(`social.test.mjs` 의 42501 시험으로 확인 — 진짜 PostgREST 가 닫힌 함수에 정확히 이 코드를 돌려주는지는 이 저장소에서 확인하지 못했다. 다른 코드가 오면 허브는 '연결 문제'로 보고 2분마다 다시 묻고 일부 버튼에 오류 안내가 뜰 수 있다). 비상용이다.
  **다시 켜기: 12-10 파일을 Run 하면 빛길만 열린다 — 성채전은 이 파일이 일부러 건드리지 않아 닫힌 채 남고 아무 메시지도 없다. 12-11 도 올렸다면 12-10 → 12-11 순서로 파일 둘 다 Run 해야 한다**(12-11 만 Run 하면 성채전만 열리고 빛길은 닫힌 채다). 위 확인 3 과 12-11 확인 2 로 열린 상태를 확인한다.
```sql
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'szf\_%' loop
    execute format('revoke execute on function %s from anon, authenticated', f.sig);
  end loop; end $$;
notify pgrst, 'reload schema';
```
- 정지(`banned_at`) 계정은 모든 쓰기가 `szf:forbidden`, 다른 사람 화면(링크·표지·우편·이름 조회)에서 사라진다. 멀티 정지(`mp_suspend`)는 악수를 막는다. 차단(`friendships.status='blocked'`)하면 **그 순간 링크와 아직 안 연 우편이 지워지고**(트리거) 표지가 서로 안 보인다 — 풀어도 되살아나지 않는다. 차단당한 쪽에는 차단 사실이 드러나지 않는 실패가 돌아간다. 링크를 끊으면(어느 쪽이든) 이미 날아오던 우편도 안 보인다. 프로필이 없는 계정(가입 도중)은 악수·우편·표지를 만들 수 없다(`szf:no_profile`).
- 청소: 만료 악수 코드(1시간 지난 것)·14일 지난 우편·60일 지난 하루 행·옛 분당 계수·틀린 코드 계수·이틀 지난 개인별 점수 행·2시즌 전 참가 기억·180일 지난 일별 집계는 쓰기 호출의 약 2% 에서 알아서 지운다(`pg_cron` 불필요). 바로 비우고 싶으면 `select public.szf_housekeep();`.
- 한도(서버가 강제): 기기 키 계정당 4개·하루 새 키 5개 · 링크 60(보이는 링크 기준) · 악수 코드 10분 1회용·틀린 코드는 계정당 10분 20번 · 포드 하루 3개 보내기/5개 열기 · 쌍당 하루 우편 10통(받는 사람이 열었는지와 무관) · 받는 사람의 안 연 우편 200통(넘치면 조용히 버려짐) · 하루 20점 · 목적지당 표지 1개(바꾸면 응답 초기화, 감사는 (목적지·작성자·응답자) 한 쌍에 평생 1번) · 표지당 응답 1번 · 감사 하루 10개 수령 · 쓰기 분당 30회 · 연합 변경 시즌당 1회 · 시즌 보상은 직전 시즌만 수령 · 우편 14일 보관.
- 틀린 악수 코드는 예외가 아니라 `{ok:false, error:'hs_bad'}` 로 돌려줘 시도 횟수가 남는다(예외로 끝나면 같은 호출의 계수도 되돌아가기 때문). 코드는 8자(31가지 문자, 약 8.5조 경우)이고 계정당 10분에 20번까지만 틀릴 수 있다.

## 개인정보 방침에 넣을 것 (이 기능이 저장하는 것)
계정 id(`auth.users`)에 묶여 저장되며, 계정을 지우면 전부 함께 지워진다(`on delete cascade`). 닉네임은 복사하지 않고 보여 줄 때 `profiles` 에서 읽는다. 이메일·IP·위치·접속 시각·온라인 여부·자유 입력 글은 **저장하지 않는다**(우편·표지는 정해진 문구 번호뿐). 위 표의 분당 계수·하루 기록처럼 한도를 세려고 남는 '마지막으로 쓴 분/날'은 서버 내부에만 있고 어떤 화면·응답에도 나오지 않는다.

| 저장 | 내용 | 얼마나 |
|---|---|---|
| 공개 게임 프로필 | 연합, 조종사 겉모습 번호, 가장 멀리 연 섹터(자기 보고), 별 수, 중계기 위치, 연합 변경 시즌, 예약한 다음 연합과 적용 주. **마지막 동기화 시각은 저장하지 않는다** | 계정 삭제까지(다른 사람에게는 링크한 사이·표지 작성자·세계 전선에서만 보임) |
| 기기 키 | 계정 id 와 기기 공개키(방송 서명 검증용 — 비밀키가 아니다), 올린 시각·마지막으로 쓴 시각(서버 내부에만 있고 어떤 화면·응답에도 나오지 않는다). 한 계정에 최대 4개 | 계정 삭제까지(오래 안 쓴 키는 새 키가 올라오면 밀려난다) |
| 링크 | 두 계정 id 와 맺은 시각 | 한쪽이 끊거나 계정 삭제까지 |
| 악수 코드 | 코드·계정 id·(지정 악수면 상대 계정 id)·만료/사용 시각 | 10분 유효, 만료 1시간 뒤 청소 |
| 빛 우편 | 보낸·받는 계정 id, 보낸 쪽 섹터, 종류, 문구·몸짓 번호, 보낸 시각, 도착 시각, 연 시각 | 14일 |
| 다녀간 곳·첫 개척 | (계정, 목적지) 쌍, 목적지별 다녀간 수, 첫 개척자 id·시각 | 계정 삭제까지(첫 개척자는 삭제 시 비워짐) |
| 표지·응답·감사 | 작성 계정, 목적지, 틀·낱말 번호, 작성 시각, 응답한 계정 id, 받은 감사 수, 대기 감사 수·오늘 받은 수, (목적지·작성자·응답자) 응답 이력 | 계정 삭제까지 |
| 하루 기록 | 계정·날짜별 점수·포드 수·오늘 처리한 항목 표시(길 밝히기에 쓴 사람 id 포함)·새 기기 키를 올린 횟수 | 60일 |
| 세계 전선 집계 | (날짜, 섹터, 연합)별 점수 합계·사람 수·순위 가중 점수 | 180일 |
| 칸 안 개인별 점수 | (날짜, 섹터, 연합, 계정)별 점수 — 순위 가중 합을 계산할 때만 쓴다 | 이틀 뒤 청소 |
| 시즌 참가·수령 | 시즌·계정·연합, 수령한 포드 수 | 약 3시즌(12주) — 그보다 옛 시즌의 참가·수령 행은 쓰기 호출이 지우거나 계정 삭제 때 함께 지워진다 |
| 시즌 결과 | 시즌 번호, 승자 연합, 마감 시각 — 계정 id 가 없다 | 지우지 않는다(계정과 무관한 기록) |
| 분당 계수 | 계정별 분 단위 쓰기 횟수(마지막으로 쓴 **분**이 남는다 — 어디에도 반환하지 않는다) | 2시간이 지나면 청소 |
| 틀린 악수 코드 계수 | 계정별 10분 창의 틀린 횟수 | 1시간 뒤 청소 |

## 되돌리기 (실행하지 말 것 — 완전히 지울 때만)
위 '끄기'로 충분하다. 데이터까지 전부 지우려면 아래를 Run(되돌릴 수 없다). 사이트 코드는 서버가 없으면 이 기능을 조용히 숨긴다.
**12-11 성채전을 올렸다면 순서가 있다: 먼저 12-11 문서의 '되돌리기'로 성채전을 지우고, 그다음에 이 블록을 Run.** 성채전 표가 남아 있으면 이 블록은 맨 앞에서 `szf 되돌리기 중단: …` 오류를 내고 아무것도 지우지 않는다(그 오류가 나오면 12-11 먼저).
```sql
do $$ begin
  if exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
             and (c.relname = 'szf_keep' or c.relname like 'szf\_siege\_%')) then
    raise exception 'szf 되돌리기 중단: 성채전 표가 남아 있다. 12-11 문서의 되돌리기를 먼저 Run 한 뒤 이 블록을 다시 Run 할 것 (아무것도 지우지 않았다)';
  end if;
end $$;
begin;
do $$ begin
  if to_regclass('public.friendships') is not null then drop trigger if exists szf_on_block on public.friendships; end if;
end $$;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'szf\_%' loop
    execute format('drop function %s', f.sig);
  end loop; end $$;
drop table if exists public.szf_season_claims, public.szf_season_part, public.szf_season, public.szf_hs_fail, public.szf_rate, public.szf_daily,
    public.szf_contrib, public.szf_tally, public.szf_thanks, public.szf_ack_hist, public.szf_acks, public.szf_beacons, public.szf_clears, public.szf_dest, public.szf_mail,
    public.szf_hs, public.szf_links, public.szf_keys, public.szf_pilots, public.szf_clock;
notify pgrst, 'reload schema';
commit;
```
