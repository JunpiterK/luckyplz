# 운영자 SQL — 2026-12-24 (「한 획 도둑」 도둑 게시판)

**달라지는 것**
- 10분 사건부의 「한 획 도둑」에서 만든 사건을 **게시판에 붙이고 남이 푼다**. 푼 사람이 잃은 시간은 만든 사람의 '훔친 시간'으로 쌓인다. 로그인·이름·자유 글 없음(기기마다 '투숙객 1042' 번호).
- 표 3개(`ring_guest`·`ring_case`·`ring_play`)와 함수 6개(`ring_put`·`ring_deal`·`ring_done`·`ring_mine`·`ring_top`·`ring_bad`)만 **추가**한다. 손님(로그인 안 함)도 함수를 부른다. 표는 직접 못 읽는다.
- **적용 전에도 사이트는 정상이다.** 게시판은 함수가 답할 때만 보인다. 사이트 코드와 이 SQL 은 순서 무관.

**2026-12-24 14:15 쯤 운영 DB 에 적용됨.** 실제 주소로 확인한 것: 함수 여섯 개가 모두 답한다 · 표 세 개는 직접 읽으면 `permission denied` · 실제 사이트에 게시판 카드가 뜨고 호텔 사건을 잡을 수 있다. 확인할 때는 쓰지 않는 부름만 했다(행 0개).

## 적용
SQL Editor 에 `supabase/migrations/2026-12-24-ring-wall.sql` 을 통째로 붙여 넣고 Run 한 번. 멱등(다시 돌려도 쌓인 행은 남는다). 끝의 자가 시험이 하나라도 틀리면 **전체가 취소**되고 `ring 자가 시험 실패: …` 문구가 나온다 — 그 문구를 알려 줄 것. 자가 시험이 만든 행은 모두 되돌린다.

## 확인
파일 맨 끝 select 가 **한 행**: `selftest` = `ok N checks`, `funcs_ok · tables_rls · tables_locked · anon_open` 전부 true.
나중에 살아 있는지 볼 때:
```sql
select public.ring_top();
```
`{"ok": true, "thieves": [...], "cases": …}` 가 나오면 된다(처음에는 전부 0).

## 사건 하나 숨기기
사건 링크의 `c=` 뒤 글자가 코드다.
```sql
update public.ring_case set hidden = true where code = '여기에 코드';
```
되살리려면 `false`. 숨기면 남에게 나눠 주지 않고 순위에서도 빠진다(만든 사람의 목록에는 남는다).

## 끄기
```sql
drop function if exists public.ring_put(uuid, text), public.ring_deal(uuid, int),
    public.ring_done(uuid, bigint, int, int, boolean), public.ring_mine(uuid), public.ring_top(), public.ring_bad(uuid, bigint);
notify pgrst, 'reload schema';
```
표(쌓인 사건)는 남고 게시판만 사라진다. 다시 켜려면 SQL 파일을 한 번 더 Run.

## 알아 둘 것
- 한도: 새 사건 기기당 24시간 30건·전체 3000건, 결과 기기당 24시간 300건. 기기 값은 브라우저가 만들므로 작정한 사람은 기기 한도를 넘길 수 있다(전체 한도는 남는다).
- 기록은 각자 브라우저가 알려 주는 값이라 '훔친 시간'과 순위는 꾸밀 수 있다(가짜 기기 3대 · 요청 5번이면 1위). 이상한 순위가 보이면 그 사건을 숨기면 순위에서 빠진다.
- 읽지 못한다는 알림이 3대 모이고 푼 사람이 없으면 저절로 숨는다.
- 청소는 올리기 때 가끔 저절로: 120일 지났고 60일 동안 아무도 안 푼 사건, 결과 행은 최근 50만 개까지.
