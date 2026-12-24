# 10분 사건부 (id `mystery`) — 만들고 시험하고 그리는 법

> 2026-12-24 부터 이 게임의 본문은 **시즌 1 「자정 10분 전」**(여섯 화 이야기 추리)이다. 아래 "시즌 1" 절이 지금 게임이고,
> 그 아래 옛 절(사건 c01 「아홉 시 십오 분의 유리」 — 눈높이로 증명하는 6분 수사)은 소스만 남아 있다(`build.py --legacy` 로만 실린다).

## 시즌 1 (지금 게임)

1. **이야기 원천**: `scripts/mystery/season1/ep1.txt … ep6.txt`(대본 — 한 줄 = 한 명령, `한국어 | English`). 설계는 [docs/mystery/season1/BIBLE.md](../../docs/mystery/season1/BIBLE.md), 손놀이는 [TOYS.md](../../docs/mystery/season1/TOYS.md). **말이 다르면 대본이 맞다.**
2. **그림**: `python scripts/mystery/season1/art_build.py`(원본은 저장소 밖 `luckyplz_art/mystery_s1/raw`) → `public/assets/mystery/s1/*.webp` + `art.json`(내용 지문). 한글이 바뀌면 `python scripts/mystery/season1/ui_art.py font`(쓰는 글자만 담은 손글씨 글꼴)를 다시 돌린다. 초대 링크 그림은 `og_key.py` → `python scripts/gen-og-games.py mystery`. 주소 뒤에는 지문만 붙인다(빌드 스탬프 금지). **손이 단서인 그림은 방향을 지킨다** — 차 실장 두 장과 주 씨 첫 장은 좌우를 뒤집어 넣는다(반지·셰이커를 든 손 = 왼손). 다시 뽑으면 어느 손인지부터 본다
3. **빌드**: `python scripts/mystery/build.py`(대본을 `compile.py` 로 묶고 `src/6*·7*·98` 과 함께 페이지 펜스에 넣는다. `--check` = 페이지가 원천과 같은지). **펜스 안을 손으로 고치지 말 것.**
4. **코드**: `61` 데이터·저장·호텔 시계 · `62` 무대(배경·인물·소품) · `63` 말·고르기·살펴보기·수첩 · `64` 소리(전부 합성) · `65` 대본 해석기 · `66` 첫 화면·화 고르기·끝 카드 · `67` 같이 하기 · `65b` 연결 고르기·흔적 숫자·증인 화면 · `70~73` 손놀이 19가지 · `74` 소품 덧그림 · `76` 빨간 연필로 다시 보기.
   - **빨간 연필(76)**: 여섯 화를 다 푼 사람이 다시 볼 때만 켜진다. 대본의 `@mark 이름 n 자리 | 한 줄 ko | en | 귀띔 ko | en` 이 '지금 여기 흔적이 있다'는 창을 열고(뒤따르는 명령 n 개 동안), 그 사이 연필을 누르면 동그라미와 한 줄이 나온다. 열두 개를 다 찾으면 두 사람 사진의 뒷면. 처음 보는 사람에게는 아무 일도 하지 않는다. 대본을 고칠 때 `@mark` 줄이 붙어 있는 대사를 옮기면 표시도 같이 옮긴다
5. **지킬 것**
   - 호텔 시계는 2화 (딸깍) 뒤로 7/6 배로 간다(`S.clock`). 화면 맨 위 시계, 배경 속 괘종시계 바늘, 대사 속 시각이 모두 이 규칙을 따른다. 시각을 고치면 BIBLE 의 환산식으로 전부 다시 맞춘다.
   - 필요한 단서는 답을 고르기 전에 모두 보여 준다. 오답 보기에는 반박 대사가 있어야 한다. 이야기의 핵심 한마디는 플레이어가 누른다.
   - 실존 인물·회사·연도 금지. 유혈 금지. 화면 전체 흔들림 금지.
   - `MYS.ui.el` 의 style 은 `--이름` 꼴 사용자 속성도 받는다(2026-12-24 부터 — 그 전에는 조용히 버려졌다). `.s1-over` 층은 `pointer-events:none` 이라 그 안에 누를 것을 두면 그 요소에 `pointer-events:auto` 를 준다.
   - 놀이를 고치면 `api.fast`(시험용 빨리 감기)와 '빨리 넘기기'(이미 푼 화) 두 길도 끝나는지 본다.
   - 같이 하기의 판 이름표는 `번호:화:방장 세대`, 앞뒤는 (세대, 번호·단계) 순서로만 정한다(시계로 정하지 않는다).
6. **시험**(`SLOT=a|b node scripts/frontier/shot.mjs <대본> --timeout 초`, 동시에 둘까지)
   - `tests/s1_play.steps.mjs` — `EP=1..6 V=p|s|l|m|d|t L=ko|en SCENE=<표식>` 처음부터 끝까지 진짜 누르기. `WRONG=1` 일부러 틀리기 · `SKIP=1` 놀이 건너뛰기 · `QUICK=1` 빨리 넘기기 · `PEN=1` 빨간 연필로 다시 보기(`PEN=last` = 이 화의 흔적만 남긴 상태 → 사진 뒷면까지)
   - `tests/s1_toy1.steps.mjs` — `T=cabinet,circle V=p,s,d L=en` 놀이만 골라 진짜 손으로 풀기 · `s1_cards` 끝 카드·목록 넘침 · `s1_props` 소품 · `s1_boot` 첫 화면
   - `node --test scripts/mystery/tests/s1_group.test.mjs`(방 규칙) · `ONLY=make|drop node scripts/mystery/tests/s1_room.mjs`(진짜 페이지 세 장, 로컬 중계)

## 한 획 도둑 (시즌 1 옆에 사는 놀이)

왜 만들었고 무엇을 재는지는 [SOCIAL_LOOP.md](../../docs/mystery/season1/SOCIAL_LOOP.md). 불이 꺼진 몇 초 동안 도둑이 걸은 길을 한 획으로 긋는다. 훔치는 것도 잡는 것도 같은 한 획이다.

1. **코드**: `80` 규칙(`MYS.ringRules`, DOM·시계·난수 없음 = 같은 입력이면 같은 판) · `81` 링크·날짜·계급(`MYS.ringCode`) · `82` 판(그리기·긋기·재연) · `82a` 글 · `83` 혼자(연습·오늘의 어둠·야간 순찰·훔치기·링크·답장) · `84` 방 「모두가 도둑」 · `85` 도둑 게시판. 첫 화면 입구는 `66`, 방 고르기는 `67`.
2. **규칙 한 벌**
   - 지어낸 말은 정확히 하나(도둑). 만든 판은 **모든 길을 걸어 보고** 증언을 다 맞출 수 있는 사람이 한 명뿐일 때만 내놓는다. 훔친 사건을 링크로 받을 때도 `K.check` 가 같은 검사를 다시 한다
   - 손님의 기억 방식: `t` 몇 초인지 다 · `d` 어느 쪽 · `n` 몇 번 · `f` 처음 초 · `l` 마지막 초. 답이 안 갈리면 `theft()` 가 그 손님을 `t` 로 바꾸므로, 화면은 늘 `b.g[i].k` 를 본다(인물의 원래 방식을 가정하지 말 것)
   - 긋는 동안 꼬리표 색은 `G.fit` 하나가 정한다: 초록 ✓ = 딱 맞음 · 빨강 = 이미 틀린 길(더 그어도 못 돌아온다) · 흰색 = 아직 모름
   - 점수는 **초 단위**(`K.sec`). 되찾은 시간 = 10분 − 쓴 시간 − 헛다리(1분, 2분, 3분…). 화면의 모든 수가 이 식에서 나온다
   - **`G.VER` 를 올리거나 단계 표·날짜 소금을 고치면 이미 보낸 링크와 오늘의 판이 바뀐다**
3. **판 만들기는 일꾼(Worker)이 미리 한다**(`83` 의 `ahead`·`withCase`·`many`). 페이지에서 `80`·`81` 의 `<script>` 글자를 그대로 꺼내 쓰므로, 두 파일은 `self.MYS` 만 있으면 도는 상태를 지킬 것(DOM·다른 모듈을 부르면 일꾼이 죽고 화면에서 직접 만든다 — 느린 폰에서 1초쯤 멈춘다)
4. **링크와 답장**(`81` 의 `qCase`·`fromUrl`): `c=` 사건 · `a=` 답장(걸린 시간·헛다리·만든 이의 표) · `d=` 오늘의 도전장 · `b=` **갚아 주기**(새 사건 `c=` 에 앞 사건의 답장을 붙인 것 — 받는 사람이 열면 훔친 시간이 쌓이고 곧바로 새 사건이 뜬다). `r=` 는 방 주소라 쓰지 말 것. 같은 사람의 답장은 한 번만 센다 · `k=` 보낸 사람의 계급(보여 주기만)
   - 보내는 주소는 **미리보기 그림이 다른 작은 페이지**다: `/games/mystery/c|a|d/[en/]?…` → 본 페이지로 넘어간다(noindex, `utm_source=thief`). 글·그림은 `season1/og_ring.json` 이 원천이고 `node scripts/frontier/shot.mjs scripts/mystery/season1/og_ring.steps.mjs` 로 찍은 뒤 `python scripts/mystery/season1/og_ring.py` 가 페이지와 그림을 다시 쓴다(손으로 고치지 말 것)
   - **계급은 하나다**: 이야기 한 화를 처음 풀면 `Q.story(화, 헛다리)` 가 되찾은 시간을 보탠다(화마다 10분 − 헛다리, 5화는 없음, 마지막 화 두 배 → 다 풀면 1시간 = '야간 당직'). 표는 `81` 의 `K.RANKS`·`K.HANDS`, 화면은 끝 카드 왼쪽 위 표(`s1-rkp`)·첫 화면 한 줄(`s1-hook rk`)·계급표(`Q.ladder`)
5. **저장**: `lp_mys_ring`(기록·계급·풀다 만 사건의 시계 `hold`) · `lp_mys_wall`(게시판) · 받은 링크는 이 탭의 `lp_mys_ring_in`. 시계는 1초마다·숨길 때·나갈 때 적어 두어 새로고침으로 되감기지 않는다
6. **게시판(서버)**: `supabase/migrations/2026-12-24-ring-wall.sql` 을 운영자가 넣어야 열린다([OPERATOR_SQL_2026-12-24.md](../../docs/OPERATOR_SQL_2026-12-24.md)). **2026-12-24 14:15 에 운영 DB 에 들어갔다**(함수 여섯 개 응답·표 직접 읽기 막힘을 실제 주소로 확인). 함수가 없으면(404) 카드가 아예 안 보이고 10분 동안 다시 묻지 않는다(6시간으로 뒀더니, 여는 날 먼저 열어 본 기기에서만 안 보였다). 사건을 붙인 사람에게는 이야기 첫 화면의 「한 획 도둑」 카드가 자리 비운 사이 훔친 시간을 먼저 말한다(`W.tell`). 로컬에서는 `?dev=1&wall=http://127.0.0.1:포트` 로 시험 서버를 붙일 때만 켜진다 — **시험을 운영 DB 에 붙이지 말 것**
7. **바로 가기**: `?dev=1&lang=ko&ring=home|day[:호]|night[:밤]|steal[:씨앗]`
8. **시험**
   - `node --test scripts/mystery/tests/ring.test.mjs`(규칙·링크·계급 · `make() 시간` 은 PC 가 바쁘면 실패할 수 있다 → 혼자 다시) · `ring_room.test.mjs`(방 규칙) · `ring_wall_sql.test.mjs`(실제 SQL 을 PGlite 로)
   - `SLOT=a ONLY=1..7 V=p|s|l|m|d|t L=ko|en NIGHTS=3,9 node scripts/frontier/shot.mjs scripts/mystery/tests/ring.steps.mjs --timeout 172`(진짜 긋기 — 1 처음 온 사람 · 2 야간 순찰 · 3 오늘의 어둠과 도전장 · 4 훔치기→링크→답장→갚아 주기 · 5 손버릇(톡톡·지우기·키보드·헛다리) · 6 규칙·넘침 · 7 시계를 되감지 못한다)
   - `SLOT=b V=s node scripts/frontier/shot.mjs scripts/mystery/tests/ring_wall.steps.mjs --timeout 172`(게시판 — 실제 SQL 을 올린 `ring_wall_server.mjs` 에 붙는다)
   - `node scripts/mystery/tests/ring_room_live.mjs`(진짜 페이지 세 장, 로컬 중계)
9. **아직 그림이 없는 것**은 벡터로 그려 두었다. 무엇을 어떤 이름으로 넣으면 저절로 바뀌는지는 [ART_TODO.md](../../docs/mystery/season1/ART_TODO.md)

---

## 옛 사건 c01 (소스만 남음)

1. **빌드**: `python scripts/mystery/build.py` — `src/NN-*.js|css` 와 `case01/*.json` 을 `public/games/mystery/index.html` 의 펜스(`mys:css|data|js`)에 인라인한다. `--check` 는 페이지가 원천과 같은지. 펜스 안을 손으로 고치지 말 것.
2. **단위 시험**(브라우저 없음): `node --test scripts/mystery/tests/*.test.mjs` (폴더째 `node --test scripts/mystery/tests/` 는 이 Node 에서 실패한다 — 파일 글롭으로). 파일 5개: `rules.test.mjs`(규칙) · `data.test.mjs`(사건 데이터) · `room.test.mjs`(메모리 안 가짜 방) · `views-geom.test.mjs`(배치 계산 순수 함수, 두 벌 × 폭 320~500) · `shell-static.test.mjs`(셸 정적 검사 + 절약 모드 가드). 개수는 시험이 늘 때마다 바뀌니 세지 말고 '전부 통과'만 본다. `room.test.mjs` 는 단언이 실패하면 타이머가 남아 끝나지 않는다 — `timeout 200 node --test --test-force-exit …` 로 돌리고 출력은 파일로 받는다.
3. **장면 검사**: `cd scripts/mystery/case01 && python check.py` — CASE01 §12 의 54행(숨김 여유·시야선·가림막 폭 등)을 Blender 로 잰다. 지오메트리를 고치면 `python export_geom.py --live` 로 `geom.json` 을 다시 쓴다(`--out 경로` 를 주면 그 파일에만 쓴다 — 둘 다 없으면 아무것도 쓰지 않는다)(원천은 `scene.py` 한 곳).
4. **그림 굽기**: `python scripts/mystery/case01/render.py --quality draft|final [--only r10,r11] [--list] [--redo] [--finalize]` — 파노·가림막 레이어·클로즈업·정지 그림을 `public/assets/mystery/c01/rNN.webp` 로. `--finalize` 가 `case01/assets.json`(내용 지문 `v`)을 다시 쓴다. 지문이 곧 주소의 `?v=` 라서 **그림을 바꾸면 반드시 finalize → build** (빌드 스탬프 금지).
5. **자리표시·그림 세트 바꾸기**: `python scripts/mystery/placeholder_assets.py [--check]` — 진짜 파일이 없는 id 에만 글자 자리표시를 만든다(지금은 진짜 86장). 다른 그림 세트로 바꿀 때(스테이징 → 게임)는 `python scripts/mystery/promote_art.py` — `assets.json`(지문)·`geom.json` 까지 함께 옮기므로 손으로 파일을 덮어쓰지 말 것. 옮긴 뒤에는 build → 단위 시험 → 첫 판 시험. **웹 글꼴 없음**: 페이지는 구글 글꼴을 받지 않는다(`--mys-font` 는 시스템 글꼴 목록) — 글꼴 요청이 생기면 `shell_entry` 의 마지막 검사가 막는다.
6. **화면 검수(진짜 입력)**: `ONLY=<번호> node scripts/frontier/shot.mjs scripts/mystery/tests/<파일>.steps.mjs --timeout 280` — 하네스가 잠금을 잡으므로 **한 번에 하나**, 한 번에 4분 30초를 넘기지 않게. 캡처 폴더는 `MYS_OUT`(없으면 이 기계의 `os.tmpdir()/mys-test/`). 페이지는 `/games/mystery/?dev=1&seed=<n>&lang=ko|en`. `__mys.where('이름')`(`MYS.dev.reg` 로 등록된 단추의 화면 좌표)을 읽어 `p.tap` 으로 누른다. 시드 없이 열면 첫 판 = 연습 사건.
   - `first-run.steps.mjs` — 1 첫 방문자 360x780 · 2.1 390x844 · 2.2 320x568 · 2.3 가로폰 · 3 PC 마우스·키보드 · 4 영어 320 · 5.x 시드별. **무인이 기본**(범인을 데이터에서 읽어 지목 = `WHO=right`). 사람이 캡처를 보고 답하게 하려면 `WHO=ask`(`OUT/ans_<key>.txt` 를 기다린다).
   - `hostile.steps.mjs` — 적대적 입력 6.1~6.20(더블탭·끌기·백그라운드·새로고침·WebGL 끔·느린 회선·표식 정확도 · 6.14 두 표식 한가운데 → 고르기 창 · 6.15 320 판 전 표식 점 누름 · 6.16 넓은 판 막이 · 6.17 클로즈업 단추 위치(ko·en) · 6.18 사진 썸네일 DPR).
   - `shell_entry|focus|notebook|hints|sound.steps.mjs` — 셸 화면별(진입 대비·초점 고리·수첩·램프·소리). `ONLY` 없이 그냥 실행. `shell_hints` 는 `LANG_T=en`.
   - 하네스 도우미: `_drive.mjs`(T·audit·snap) · `_round.mjs`(한 판 진행기) · `_env.mjs`(규칙 시험용 로더).
7. **등록**: `python scripts/mystery/register.py --check|--dry-run` — 홈·lpBgm(SKIP_GAMES)·도움말·sitemap·llms.txt·OG 같은 공용 파일 8곳. 공용 파일이라 통합 담당이 건드리지 않았다(`lpGames.js` 줄만 적용됨).
8. 문서: 규칙 `docs/mystery/DESIGN.md` · 사건 `CASE01.md` · 경계·API `ENGINE.md`(맨 아래 '실제와 다른 곳').
9. 캐시: HTML·`public/js/` 를 건드린 세션의 끝에 한 번만 `bash scripts/bump-cache.sh`(저장소 규칙, 커밋당 아님).
10. 방 모드: 메모리 안 가짜 방 시험은 `tests/room.test.mjs`. **실제 여러 화면 시험(그룹)** = `node scripts/mystery/tests/group_online.mjs`(공용 `scripts/mp/` 릴레이+헤드리스 Edge 4대: 방장·게스트 둘·늦참자, 로컬 릴레이만 · G1~G14(G14 = 방장 내기 입력 초점, `ONLY=G14` 로 `group_focus.mjs` 가 돈다) · 환경변수 `ONLY` `HIDE_S`(숨김 초, 기본 40) `DUR` `AX` `PORT`). 수사 시간은 개발 전용 `?dev=1&mt=<수사ms>,<지목추가ms>` 로 줄인다. 12명 비용은 `node scripts/mystery/tests/group_cost12.mjs`. 방 화면 겹침(사이트 방 알약과 윗줄)은 `group_hud.mjs`(`ONLY=lobby,top,away` 와 `ONLY=screens,accuse` 로 나눠), 한 판 더 경로만 빨리 보는 것은 `group_sync.mjs`(`OFF_AT_AGAIN` `TAKEOVER` `FAULT_S`). 그림 굽기 스크립트(`case01/render*.py`·`lookdev/style_B_ink.py`)의 중간 산출물 폴더는 환경변수 `MYS_WORK`(없으면 시스템 임시 폴더의 `mys-work`). `EADDRINUSE`(포트 사용 중)는 다른 시험이 도는 중이라는 뜻 — 끝나길 기다릴 것. 캡처 기본 폴더는 `MYS_OUT` 또는 `os.tmpdir()/mys-test/room/`. 빌드 중에는 돌리지 말 것(릴레이가 `public/` 을 바로 서빙).
   - **방 안 화면 배치 시험** `tests/group_hud.mjs`(2026-12-18): `ONLY=lobby,top,away node scripts/mystery/tests/group_hud.mjs`(대기실 하단 바·채팅·제목 / 윗줄 다섯 상자·램프·방 알약 / 숨겼다 돌아와도 일시정지 창 없음)와 `ONLY=screens,accuse ...`(아랫줄 글자·알림·확대 알약·지목 안내 줄·공개 꼬리표·결과 틈). 방장 360x780 ko + 게스트 320x568 en, 로컬 릴레이만(`PORT` 기본 8761), 한 번에 하나(5분 안짝).
   - **화면 대조 사진** `tests/ui_sheet.steps.mjs`: `TAG=before|after ONLY=1(360 ko)|2(320 en)|3(PC 마우스) MYS_OUT=<폴더> node scripts/frontier/shot.mjs scripts/mystery/tests/ui_sheet.steps.mjs`.
