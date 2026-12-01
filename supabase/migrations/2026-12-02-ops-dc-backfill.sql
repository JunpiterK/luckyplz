-- =====================================================================
-- Migration: 상황판 봇 필터 보강 — 이미 쌓인 기록에 소급
-- Date:      2026-12-02
-- Purpose:   functions/api/p.js 의 데이터센터(DC) 목록에 2026-12-02 추가한
--            통신사 11곳을 수집 첫날(11-12)부터 쌓인 lp_hits 에도 dc 로 표시하고,
--            일별 요약(lp_stat_days)을 처음부터 다시 만든다.
--
-- 근거:  11-12 ~ 12-02 상황판 기본 집계 1,004세션 전수 분석. 아래 곳에서 온
--        284세션 중 10초 체류·2페이지·게임 플레이가 하나라도 있는 세션은 0건
--        (NAVER Cloud 79 · NTT America 58 · Beijing Guanghuan 28 · Beijing Sinnet 24 ·
--         Collyer Quay 27 · ACEVILLE 22 · Palo Alto Networks 21 · NHN-NET 10 ·
--         HostRoyale 9 · Huawei Public Cloud 3 · Melbikomas 3).
--
-- 되돌리기: dc 는 지우는 게 아니라 표시만이다. 상황판의 '서버IP 포함'(inc_dc)으로
--        언제든 다시 볼 수 있다. 원래대로 하려면 같은 조건으로 dc = false 로 돌리고
--        아래 3단계를 다시 실행하면 된다.
--
-- 적용:  Supabase → SQL Editor 에 통째로 붙여 넣고 실행. 여러 번 돌려도 같은 결과.
-- =====================================================================
begin;

-- 1. 과거 기록 표시 (p.js 의 추가분과 같은 목록)
update public.lp_hits
   set dc = true
 where not dc
   and asorg ~* '(naver cloud|ntt america|guanghuan xinwang|sinnet|aceville|collyer quay|palo alto networks|nhn-net|hostroyale|melbikomas|huawei public cloud)';

-- 2. 일별 요약을 수집 첫날부터 다시 — housekeep 은 마지막 요약 다음 날부터 채운다
delete from public.lp_stat_days where day >= date '2026-11-12';

-- 3. 요약 다시 만들기(어제까지)
select public.lp_stat_housekeep();

commit;

-- 확인: 첫 줄의 dc_rows 가 늘고, 일별 방문자가 전보다 줄어 있으면 적용 완료
select count(*) filter (where dc) as dc_rows, count(*) as all_rows from public.lp_hits;
select day, visitors, sessions, pageviews from public.lp_stat_days order by day;
