# 스페이스-Z: 은하 개척 — 확정 설계서 (2026-12-10, 감독판)

> 운영자 요청: 스페이스-Z 배경이 허접·한정 → 천체 배경 100장 활용 / 지속성·대결·멀티 강화 / 기존 행성 피하기는 한 모드로 /
> 은하마다 미션을 깨는 연속 캠페인 / 수익화가 가능할 만큼 스펙타클하고 스토리가 탄탄한 우주개발 게임 / 식민지·연합 전쟁.
>
> 이 문서가 **단일 원천**이다. `design/*.md`(설계 5 + 비평 3)는 근거 자료이고, 서로 어긋나는 곳은 여기 적힌 쪽이 맞다.
> 조사 자료는 `research/map_*.md`.

## 0. 한눈에 (운영자용)

| 무엇 | 결정 |
|---|---|
| 제품 | 새 페이지 **`/games/frontier/` 스페이스-Z: 은하 개척** (미션게임 분류) = 은하 지도 · 미션 · 식민지 · 기지 · 연합 전쟁(혼자) |
| 기존 게임 | `/games/dodge/` 스페이스-Z 는 그대로 **클래식 비행** 한 모드. 기록·순위·대결 규칙 불변. 배경만 좋아진다(천체 배경 층) |
| 미션 비행 | 같은 엔진을 새 페이지가 전체 화면 iframe 으로 불러 쓴다. 엔진 안 새 판 종류 `mission`(기록 안 남김) |
| 배경 100장 | 목적지 47곳의 그림(카드·시트) + 비행 중 배경 + 전쟁 지도 노드 그림. 새 사진 자산 없음 |
| 식민지 | 깬 목적지에 거점을 세우면 실제 시간으로 자원이 쌓인다(오프라인 8~12시간 상한, 아무것도 썩지 않는다) |
| 연합 전쟁 | 성간 항로 지도 위 동시 명령 턴제. 1차 = 혼자(AI 상대, 전선 4개 + 자유 대전). 2차 = 온라인 방(2~6명, 봇 채움) `/games/frontier-war/` |
| 돈 | 무료·과금 없음. 광고 자리는 결과 화면·보급 수령 뒤 2곳에 **빈 훅**만(애드센스 미승인). 수익화의 실체 = 내일 다시 올 이유 |
| 1차 범위 | 섹터 1~5(미션 29개) 열림, 6~8 은 지도에 잠긴 채 보임 · 전선 F1~F4 · 한국어/영어 완비 |

## 1. 세계관 판정 (스토리 담당·데이터 담당 필독)

근거: `design/story.md` + `design/critique_canon.md`. 아래가 최종.

1. **허구는 하나만** — `도약(jump)`: 증인 캡슐 한 대(수 톤)만 통과한다. 사변(D등급)이고 기록 보관소 0번에 그렇게 적는다. 전파·함대·화물은 빛보다 빠를 수 없다. 그래서 **증인(조종사)이 곧 가장 빠른 우편**이다.
2. **증인 규칙** — 구슬(중계 위성)의 권리는 증인이 캡슐로 직접 와서 악수(핸드셰이크)를 끝내야 인정된다(조약상 관례, 물리 법칙 아님).
3. **사람이 사는 곳은 약 25광년 이내**(달·화성·세레스·유로파 얼음 밑·엔셀라두스·카이퍼·프록시마 b …). 그 밖은 **구슬과 자가조립 씨앗 기지(무인)** 뿐이다. 씨앗 기지는 현지 자원으로 스스로 자란다 = 게임의 "거점이 실제 시간으로 자란다".
4. **연합(bloc) 4개** — 빛 지연 때문에 지역마다 시계가 다르다. 이름·색·문양은 고정:
   `commons 헬리오 커먼즈 / Helio Commons #4DA3FF ●(점 6+1)` · `league 아펠리온 연맹 / Aphelion League #FF9A3C ▲(통행문)` ·
   `assembly 프록시마 의회 / Proxima Assembly #7BE08A ■(치우친 점)` · `choir 경청 합창단 / Listening Choir #E070C0 ⬡(겹친 호 3)`.
   전쟁 5·6번 자리는 연합이 아니다: `free 자유 선단 / Free Hulls #A8B4C8 ◆` · `lantern 등불 선단 / Lantern Fleet #3FD9C4 ⬟`. 색 + 도형을 항상 같이 쓴다(색각 배려).
   화면 글자에 "federation" 금지(영어는 bloc, 한국어는 연합). `Concord`·`Centauri`·`Meridian`·`Kuiper`·`Trojan` 이름 금지.
5. **전쟁의 정체** — 악당이 없다. 전쟁은 **빛 지연이 만든 오해**다(5장 반전: 봉쇄의 근거였던 구조 신호는 3년 전에 취소됐고 취소 전문이 오는 중이었다). 풀 것은 적이 아니라 **모두가 받아들일 시계**.
   함대는 무인 드론. 속박 궤도 안과 구슬·조선소 1만 km 안은 충돌 행동 금지(**케슬러 조약**) → 밀어내기만. 열린 공간에서는 드론이 `소실`된다.
   `캡슐 회수`는 증인(조종사)의 비행 실패에만 쓴다. 함대는 `회수`·`소실`. 죽는 사람 없음.
6. **초신성 휴전**은 중성미자 경보(빛보다 몇 시간 먼저)로 네 연합이 처음 같은 하늘을 보는 장면으로(구슬을 옮긴다는 설정 삭제).
7. 관제 목소리 보라(HOME)는 사실 → 다정함. 실패를 예언하지 않는다. 증인(조종사)은 짧고 담백한 무전 보고체(농담은 마른 농담 한 줄까지).
8. 결말: 그물이 들은 것은 자기 자신(네 색이 서로를 비춤). 마지막 줄 "알고 보니, 집이 제일 좋은 곳이었어." 는 유지.
9. 물리 고증 수정(critique_canon §2·§3)은 전부 반영: 전기분해 = H2/O2(메탄은 화성 사바티에), 유로파는 얼음 **밑** 기지, 프록시마 b 는 "붉은 저녁 정착지"(쌍성 석양 금지 — s078 은 가상 행성으로 표시), 1광년 밖은 편지 …
10. 실존 인물·회사·상표 금지. 화면에 연도 금지. 화면 글자는 최소(§7).
11. **등장인물은 사람이다 (2026-12-10 운영자 결정: "몰입감을 느끼려면 사람 캐릭터로").** 은하 개척의 화면·이야기에는 레서판다 럭키가 나오지 않는다(럭키는 사이트 마스코트로 홈 타일과 클래식 스페이스-Z 에만 남는다).
    - **증인(Witness) = 플레이어.** 증인 규칙(2번)의 그 증인이다. 캡슐을 몰고 직접 가서 악수를 끝내는 사람. 겉모습은 고르는 조종사: `kai` 카이 · `sena` 세나(늘릴 수 있다 — 저장 `set.pilot`).
    - `bora` 보라 — 지구 관제 책임자(HOME). `theo` 테오 — 거점 기술장(식민지의 목소리).
    - 연합 대변인(이미 `BLOCS.voice` 에 있던 이름): `neri` 네리 사야드(커먼즈) · `kesi` 케시 드레이(연맹) · `haru` 하루 벤(의회) · `ode` 오데 마루(합창단). 악당이 아니라 **각자 옳은 사람들**이다.
    - 그림: 인물마다 표정표 한 장(4×3, 스페이스-Z 조종사 표와 같은 순서 `smile happy wow cheer / shock hooray grin oops / worry cry salute wince`). 얼굴 그림은 운영자가 외부 도구로 그려 넣는다 — 규격·주문서는 [CAST_ART.md](CAST_ART.md), 넣는 법은 `python scripts/frontier/cast_build.py`. 그림이 없는 인물은 헬멧 우주비행사(`scripts/blender/frontier_astronaut.py`, 색으로 구분)로 나온다. 헬멧 우주비행사는 다른 플레이어의 기본 아바타이기도 하다.
12. **사람끼리의 교류는 "거리 = 지연" 한 가지 규칙으로 (2026-12-10 운영자 요청).** 같은 정거장에 있으면 실시간, 멀수록 늦게 닿는다. 설계는 [SOCIAL.md](SOCIAL.md).
13. **소속과 성채전 (2026-12-10 운영자 요청: "소속을 고르고 공성전처럼, 우주에서도 붙게").** 증인은 중립이고, 게임을 시작할 때 네 연합 중 하나의 **후원 띠**를 두른다(성능 차이 없음). 섹터 2~5 에 하나씩 있는 **성채(그 섹터의 기준 구슬 — 다른 구슬들이 시각을 맞추는 구슬)** 를 주말마다 연합끼리 겨룬다 — 기습 봉쇄가 아니라 **정해진 시각의 약속된 겨루기**다: 외곽 함대전(링크 워) → 돌파 비행 → 악수. 이긴 쪽은 `이어받았다`고 쓴다(점령·정복·봉쇄라는 말은 쓰지 않는다). 성채는 부서지지 않고(케슬러 조약) 개인의 거점·자원은 대상이 아니다. 중립 성채는 자유 선단이 맡아 지킨다. '관문'은 7장의 말이라 성채에 쓰지 않는다. 설계는 [SIEGE.md](SIEGE.md).

## 2. 페이지와 파일

```
public/games/dodge/index.html      엔진. 펜스 sz:mod:vista(완료) + sz:mod:mis(미션 판) 추가
public/games/frontier/index.html   허브. 껍데기(head·SEO)는 손으로, 본문 CSS/JS 는 build.py 가 펜스에 넣는다
scripts/frontier/src/              허브 원천 (한 파일 = 한 담당)
    10-core.js    SZF 뼈대 · i18n · 저장 · 경제 · 소리 · 광고 훅
    20-data.js    섹터·목적지·미션·보상·기술·건물·연합·스토리 줄·기록 보관소
    30-rules.js   SZFR 전쟁 규칙(순수 함수) + 봇          ← 온라인 페이지와 공유
    40-ui.js/.css 화면 뼈대(감독): 층·윗줄·탭·시트·토스트·뒤로가기 — SZF.ui
    41-flow.js/.css  제목·목적지 시트·출격/비행 다리·결과·섹터 도약 — SZF.flow · SZF.flight
    42-stage.js/.css 은하 지도(DOM+SVG) · 연출(fx 캔버스) — SZF.stage
    43-meta.js/.css  식민지·거점·수확/보급·기지(기술·기록 보관소·설정) — SZF.meta
    50-war.js/.css   전쟁 화면(WarView) + 혼자 하기 진행 — SZF.war      ← 온라인 페이지와 공유
    90-boot.js    시동
  화면별 명세와 모듈 경계는 UI.md.
scripts/frontier/build.py          src → 페이지 펜스 (/*szf:css:start/end*/ · <!--szf:js:start/end-->, 원천 한 장 = <script> 한 개), 멱등, --check
scripts/frontier/vista_manifest.py 장면표(지문) → dodge·frontier 펜스
scripts/frontier/thumbs.py         카드용 축소판 public/assets/frontier/th/sNNN.webp (240×320, 위쪽 3:4)
scripts/frontier/*.test.mjs        node --test (저장·경제·규칙·계약)
```

- 모든 JS 는 **클래식 스크립트 한 덩어리**(모듈 아님). 전역은 `SZF`(허브)와 `SZFR`(규칙) 둘뿐. 각 파일은 IIFE 로 감싸고 `'use strict'`.
- 순수 로직(저장·경제·규칙)은 DOM 없이 돌아야 한다: 파일 끝에 `if(typeof module!=='undefined') module.exports = …` 를 두어 node 시험이 `require` 한다.
- 다른 게임 파일을 import 하지 않는다. 게임 사이 연결은 URL + postMessage + localStorage 뿐.
- 시간은 `SZF.now()`(= Date.now, 시험에서 바꿔 끼움) 하나로 읽는다.

## 3. 계약 — 허브 ↔ 비행 (엔진 담당·껍데기 담당 공통)

iframe `src = /games/dodge/?mission=<id>&mv=1&from=frontier`. 메시지는 같은 출처만 받는다(`e.origin === location.origin`).

```
비행 → 허브  {t:'szf:ready', mv:1, cv:<SZ_CV>}
허브 → 비행  {t:'szf:start', c:<contract>}
허브 → 비행  {t:'szf:pause'} | {t:'szf:resume'} | {t:'szf:abort'}
비행 → 허브  {t:'szf:paused'}            엔진이 스스로 멈췄다(⏸ 단추·탭 숨김·창 벗어남) → 허브가 자기 일시정지 시트를 열고 `szf:pause` 를 되보낸다. 엔진은 허브가 `szf:resume` 할 때까지 스스로 풀리지 않는다
비행 → 허브  {t:'szf:result', …}          + localStorage 'szf_result' 에 같은 내용(전달 실패 대비, 허브가 run 으로 한 번만 처리 후 삭제)
```
- **정지 화면은 허브의 시트 하나뿐이다.** 미션 판은 엔진의 일시정지 메뉴·`PAUSED` 글자·공용 자리 비움 대화상자(`LpAutoPause`)를 쓰지 않는다. 미션 iframe 안에는 사이트 껍데기(독·메신저·푸터·하단 소개)도 없다.
- **배경 정책(미션).** 그림 한 장이 유일한 큰 배경 주인공이다 — 존의 옛 천체(히어로·성운 판)는 **그리지 않는다**(`SZV.solo`). 천체에 달린 판정은 푼다: 중계 궤도는 중심의 작은 '구슬'(빛 매듭)에 닻을 내리고, 과제 존 2·5(포보스·고리 시료)는 끄며, 목성 소용돌이는 원래 꺼져 있다. 바람(7)·다리(13)·얼음띠(5)처럼 위험물 층이 그리는 것은 그대로 보인다. **예외: 존 19(궁수자리 A*)** — 블랙홀이 무대 자체라 옛 판을 그림 위에 그대로 그리고 그림은 어둡게 누른다.
- 클래식 비행은 iframe 이 아니라 **페이지 이동**(`/games/dodge/?from=frontier`)이다. 엔진은 그 탭 세션 동안(`sessionStorage szf_from=1`) ① `← 홈` 을 `/games/frontier/` 로 돌리고
  ② 순위 판(`kind==='ranked'`)이 끝날 때 `localStorage szf_classic_q`(배열, 최대 5개)에 `{run, ms, zone, links, graze, comboMax}` 를 넣는다. 허브가 열릴 때·보일 때 비운다.

**contract (v1)**

| 필드 | 값 | 뜻 |
|---|---|---|
| `v` | 1 | |
| `id`, `run` | `m01..m47`, 허브가 만든 고유 문자열 | `run` 으로 결과 중복 처리 방지 |
| `seed`, `cv` | `50000+37*n`, 엔진 `SZ_CV` | cv 가 다르면 엔진이 `reason:'cv'` 로 즉시 답한다 |
| `z0`, `capMs` | 0~29, ms | 시작 존(존 경계에서 시작), 미션 길이 |
| `goal` | `{t:'tr'}` · `{t:'lk',n}` · `{t:'gz',n}` · `{t:'fv',n}` · `{t:'cb',n}` · `{t:'bs',id}` · `{t:'pr',f0}` · `{t:'ir'}` · `{t:'al',of:[g1,g2]}` | §4 |
| `feat` | `{fuel,beam,items,sat}` 0/1 | 단계별 기능 켬(초반 미션은 연료·아이템 끔) |
| `limits` | `{hearts:1..5, fuel:0..1}` | 시작 생명·연료 비율 |
| `mods` | `{floorMs, speedCap, noFail?}` | 난이도는 **쉬워지는 쪽으로만** — 스폰 간격 하한·탄속 상한. `noFail` = 생명이 1 밑으로 안 내려감(m01). 구슬 목표가 없는 `noFail` 판(성채 방어 비행)은 존 0 중계를 쉰다 — 구슬을 이어야 하는 판(m01)은 쉬지 않는다(2026-12-12: 쉬면 27.5초까지 누를 것이 없다) |
| `tech` | `{hearts:0..1, fuel:0..0.25, iframeMs:0..500, startItems:[≤1]}` | 허브가 자르고 엔진이 다시 자른다 |
| `bg` | `{scene:'sNNN', dim?}` | 천체 배경 고정(`SZV.override`) |
| `mercy` | 0/1 | 회수 드론: 생명 +1, 스폰 간격 ×1.15, 별 최대 2 |
| `lang` | 'ko' 등 | 엔진 표시 언어(없으면 luckyplz_lang) |
| `pv`, `bc` | `/assets/frontier/cast/<id>.webp?v=hhhhhh` · `#rrggbb` | **보이는 것만**(서명·결과에 들어가지 않는다): 조종사 표정표 · 후원 연합 색. 엔진은 형식이 맞을 때만 쓰고, 표정표가 없으면 포트레이트를 감춘다(판다로 되돌아가지 않는다) |

**result (v1)** `{t:'szf:result', v:1, run, id, seed, won, reason:'win'|'cap'|'pod'|'fuel'|'quit'|'cv', relMs, goalMs, prog:0..1, hearts, zone, stats:{links,graze,comboMax,fever,hits,tankers,fuelEnd,boss}, sig}`
- **별은 허브가 센다**(엔진은 사실만 보고한다): `SZF.econ.starsOf(id, result)` 가 목적지의 `stars:[c1,c2,c3]` 조건을 `stats` 로 판정. 조건 종류 `{t:'win'}` · `{t:'hearts',n}`(남은 생명 ≥n) · `{t:'hits',n}`(피격 ≤n) · `{t:'graze',n}` · `{t:'links',n}` · `{t:'combo',n}` · `{t:'fever',n}` · `{t:'fuel',n}`(남은 연료 ≥n, 0..1). 회수 드론(mercy)이면 최대 2개.
- **승리 판정**: 버티기형(`tr`·`pr`·`ir`)은 `capMs` 도달이 승리. 세기형(`lk`·`gz`·`fv`·`cb`)은 목표를 채우는 순간 승리가 **확정**(`goalMs` 기록)되고 판은 `capMs` 까지 이어진다(별을 더 딸 시간) — 확정 뒤에 캡슐을 잃어도 승리다. `bs` 는 보스 구간이 끝날 때 생명 ≥1 이면 승리하고 곧 끝난다. `al` 은 둘 다. 끝날 때 1.2초 도착 연출(탄 사라짐·HUD 흐려짐) 뒤 결과를 보낸다.
- `reason:'pod'` = 생명 소진(캡슐 회수). 엔진 안 낱말 'death' 는 결과·문자열로 새어 나오지 않는다.
- `prog` = 목표 진행도(실패 보상 계산용). `sig` = fnv1a32(`v|id|seed|won|relMs|JSON(stats)`) 의 16진 8자리 한 가지 철자뿐(36진수·십진수는 받지 않는다) — 장난 방지 수준. **서명 밖**: `hearts`·`prog`·`zone`·`reason` 은 서명에 들어가지 않고, 허브는 '내가 띄운 출격인가'(발급 장부)를 요구하지 않는다 — 명예 수준(장부가 사라진 비행이 실제 보상을 잃으면 안 된다). 허브가 거르는 것: 서명이 틀린 결과 · 이 저장에서 지금 날 수 없는 미션(잠긴 섹터·앞 미션 미클리어)의 결과 · 이미 받은 run(`seen`). '처음부터' 는 미수령 결과(`szf_result`)·출격 장부(`szf_run`)·클래식 대기열(`szf_classic_q`)도 함께 비운다.

**엔진 규칙(되돌리기 금지)**
- 미션 판은 기록을 남기지 않는다: `SZ_REC_DENY` 네 칸(rpc·best·daily·meta) 전부 mission 거부, `szx_log`·`szx_runs`·`szx_best_ms` 불변, 리더보드 RPC 호출 없음.
- 시드 판 취급: 플래그 비율 배포 무시(`szFlagsResolve`·`szRunSeeded` 에 mission 추가).
- 클래식·오늘의 코스·도전장·대결의 결정성은 한 비트도 바뀌지 않는다: 새 코드는 전부 `SZRUN.kind==='mission'` 가드 뒤. `rand/randH/randD` 호출 수·순서 불변. `node scripts/gate_locked.mjs det hitpath` 기준선 그대로 통과해야 한다.
- 미션 판에서는 존 이름 카드·존 천체 그림을 숨기고(천체 배경이 주인공) 결과 카드 대신 허브로 결과를 보낸다. 첫 비행 연습 안내·제목 카드·3.3초 카운트다운은 건너뛴다(1.2초 안에 비행 시작).

## 4. 미션

원천 표: `design/campaign.md` §2·§3(8섹터 47목적지, 장면 1:1). 아래로 고친다.

- **m01 = "첫 구슬 / First Bead"** 장면 s008(궤도 일출), `lk n=1`, `noFail`, 66초(플레이 시험으로 50→66, mission_playtest.md), feat 전부 끔(sat 만 켬). 깨면 바로 그 자리에 **첫 거점 무료**. (campaign 의 m01·m03 을 맞바꾼다: m03 = s098 지구 관제소 쪽, 목표는 gz)
- 평범한 항해(`tr`)는 줄인다: 섹터 첫 미션 중 3곳 이상을 복합(`al`)으로. `tr` 만으로 된 미션은 전체 5개 이하.
- m11 `capMs` 88000(보스 종료 여유 — 플레이 시험으로 68000→88000, mission_playtest.md). m25 이름 "붉은 저녁 정착지 / Red Dusk Settlement". s078 은 가상 행성 표시.
- 목적지 종류 `kind`: `home`(지구) · `orbit` · `colony`(고체·얼음 천체 표면/지하) · `wp`(경유) · `boss` · `finale`.
  **거점 가능** = `orbit`·`colony`(자원 3종 중 택1) / `wp` 는 **중계 기지**만(생산 없음, 아래 §5) / `home`·`boss`·`finale` 불가.
- 섹터 변주(브리핑에 아이콘 1개): S1 없음 · S2 먼지(시야 가장자리 어둡게, 표시 전용) · S4 차가운 연료(시작 연료 비율↓) · 그 밖은 1차에서 목표 조합으로 차별화. 엔진을 새로 건드리는 변주는 1차에 넣지 않는다.
- 별: campaign §6 표를 §3 의 조건 종류로 옮겨 목적지마다 `stars:[c1,c2,c3]` 로 적는다(c1 은 항상 `{t:'win'}`). 저장은 3비트 마스크. 실패 화면에 별 없음 — "캡슐 회수" + 다시.
- 섹터 열림: 앞 섹터 마지막 미션 ★1 이상 **그리고** 누적 별 `needStars = [0,10,20,32,42,56,66,78]` **그리고** 첫 진입 때 도약 추진제 `jumpPrp = [0,40,90,160,250,360,490,640]`.
- 1차 공개: 섹터 1~5(`live:true`, m01~m29). 6~8 은 데이터·이름·그림은 넣되 `live:false`(지도에 잠긴 채 "곧 열림").
- 오늘의 임무: 날짜 해시로 열린 미션 하나, 하루 한 번 보상 ×1.5. 시드는 `hash(YYYYMMDD,id)`.
- 클래식 비행 다리: 허브에서 건너간 클래식 순위 판만 DAT = `min(40, floor(min(ms,400000)/10000) + 2*links)` 지급, 하루 합계 40(`szf_classic_q` 를 허브가 비우며 계산).

## 5. 경제·식민지·기술 (core 담당)

자원 3개만: `prp` 추진제(얼음 전기분해) · `aly` 합금(레골리스 제련) · `dat` 관측 데이터.

| 쓰임 | prp | aly | dat |
|---|---|---|---|
| 번다 | 얼음 채굴기 · 미션 · 지구 보급 | 제련소 · 미션 · 지구 보급 | 관측소 · 별·연결·스치기 · 오늘의 임무 · 클래식 다리 · 전선 |
| 쓴다 | 섹터 도약 · 거점 4·5레벨 | 거점 세우기·올리기 | 기술 |

- **건물 3종** `ice`→prp 8/h·레벨, `foundry`→aly 6/h·레벨, `obs`→dat 3/h·레벨. 목적지마다 **자원 성향** `lean`(1개): 맞으면 100%, 아니면 60%.
  **중계 기지** `relay`(wp 전용): 생산 없음, 기지당 오프라인 상한 +1h(최대 +4h)·전체 산출 +2%(최대 +10%), 빔 연출.
- 세우기 비용 n번째(0부터) `aly = round(30*1.25^n)`, 첫 거점 무료. 레벨 2~5: aly 40/90/180/320, 4·5레벨은 prp 60/120 추가.
- 오프라인: `claim = min(now-lastClaim, capH)*rate`, `capH = 8h + 중계 보너스`(기술로 +4h, 최대 12h). 수령은 지도 위 한 번 탭(전 거점 합산). 썩지 않고 깎이지 않는다. 시계 역행은 0 으로.
- **지구 보급**: 달력 하루(기기 현지 날짜)에 포드 1개, 최대 3개 쌓임. 내용 `aly 30 + prp 12 + dat 2` × (1 + 0.25×(열린 섹터-1)). 연속 방문 +5%/일(최대 +35%), 하루 빠지면 -1(0 으로 안 떨어짐).
- **기술 6개(전부 dat)**: `hull` 장갑 생명 3→4 (10) · `damp` 피격 무적 +0.5s (25) · `tank` 연료 +25% (25) · `shield` 방패 1개 들고 시작 (45, 섹터 3 이후) · `spec` 미션 dat +20% (40) · `relay` 오프라인 상한 +4h (30). 되돌리기 없음(단순).
  기술은 **미션 판에만** 실린다(contract.tech). 클래식·오늘의 코스·대결·온라인 전쟁에는 닿지 않는다.
- **미션 보상** `base(섹터 s) = {aly: 22+8s, prp: 10+4s, dat: 2+s}`; 첫 클리어 ×1, 다시 ×0.35; 새로 딴 별 하나당 dat +(2+s). 실패 = `floor(base×(0.05+0.25×prog))` 의 aly·prp 만 — 최대 0.30 으로 다시 하기(0.35)보다 늘 적다(일부러 빨리 지는 쪽이 벌이가 좋으면 안 된다, 2026-12-10 검증).
- 연속 2번 실패하면 브리핑에 **회수 드론** 칩(기본 켜짐, 별 최대 2).
- 광고 훅 `SZF.ads.slot('mission_result'|'supply_collect', ctx)` → `Promise<{shown:false}>` 빈 구현. 보상을 이미 준 뒤에만 부른다.

**저장 `szf_save` v1** (localStorage, 쓰기는 사건 때만)
```
{v:1, rev, created, upd, lastSeen,
 res:{prp,aly,dat}, tech:{hull,damp,tank,shield,spec,relay 각 0|1},
 sec:{open:1..8},
 mis:{m01:{s:3비트, b:최고 relMs, t:시도, f:연속 실패}},
 col:[{id:'m01', b:'ice'|'foundry'|'obs'|'relay', lv:1..5}], claim:<마지막 수령 ms>, carry:{prp,aly,dat 각 0~1 미만 — 받고 남은 소수},
 earth:{pods, lastDay, streak}, daily:{day, id, done}, cl:{day, dat},
 war:{fr:{F1:{st:별 3비트 마스크, w:승}}, sk:{w,l}, seen:<규칙 안내 비트>},
 codex:<본 기록 비트 배열>, seen:[최근 run 8개], set:{lang, mute, motion},
 stats:{flights,wins,pods,ms}}
```
- 읽기는 필드별 기본값(없는 필드 = 기본), 모르는 필드는 보존. `migrate` 사슬. 저장소가 막히면 메모리로 계속하되 한 번 알린다(`savefail` → 저장 코드를 받아 두라는 안내).
- **더 새 판(`v` 가 큰) 저장은 읽기만 한다** — 묵은 페이지가 모르는 칸을 지운 채 덮어쓰지 않게(`save.state.newer`, 새로고침 안내).
- **두 탭**: 커밋 직전과 `storage` 이벤트·화면 복귀 때 저장소의 `rev` 가 더 크면 그쪽을 다시 읽는다(`save.sync()`) — 묵은 탭이 다른 탭의 진행을 덮어쓰지 않는다.
- 생산 수령은 소수를 `carry` 로 이어 간다(자주 받아도 손해 없음). 한도에 닿아 있었으면 버린다. 지구 보급의 `lastDay` 가 오늘보다 이틀 이상 앞이면(시계가 앞서 있던 때 받음) 오늘로 당긴다.
- 하루 임무 보너스는 **출격한 날** 기준(`szf_run` 의 `day`) — 비행 중 자정이 지나도 받는다. `contract({daily})` 는 그 목적지가 오늘의 하루 임무일 때만 하루 임무 씨앗을 쓴다.
- 내보내기 `SZF1.<base64url(JSON)>.<fnv1a32 36진>`; 가져오기는 **더 멀리 간 쪽**(섹터 → 별 → 기술·거점 순, 같으면 `rev` 높은 쪽, 그것도 같으면 지금 것)을 통째로(자원·기술·거점에 max 합치기 금지 = 이중 지급 방지), 별·기록·통계만 큰 쪽. 가져온 코드는 **아는 칸만 얕게 다시 짓는다**(모르는 칸·깊은 중첩·`__proto__` 버림 — 체크섬은 인증이 아니다), 더 새 판의 코드는 거절(`newer`).
- `szx_log` 등 스페이스-Z 키는 읽지도 쓰지도 않는다(1차).

## 6. 연합 전쟁 규칙 (rules 담당) — `design/war.md` 를 아래로 고친다

- 전역 `SZFR`. 순수·결정적: `resolve(state, ordersBySeat, rngf) → state'`. `Math.random`·시계 금지.
- 조각 3종: 함대(세기 정수) · 중계기 R · 조선소 Y. 노드 구조물은 비트마스크(1=R, 2=Y; 본거지만 3).
- 명령 ≤3개/라운드: `['m',from,to,n]` 이동 · `['b',node,'R'|'Y']` 건설 · `['a',node,n]` 증강.
- **규칙 층(비트마스크 `rules`)** — 혼자 하기 전선이 한 층씩 가르친다. 온라인·자유 대전 기본 = 전부.
  `1 NET` 중계망(끊긴 노드: 산출 0) · `2 BUILD` 건설·증강(없으면 라운드마다 본거지 +2 자동 증원) · `4 KESSLER` 구조물 노드는 밀어내기만/열린 공간은 피해
  (없으면: 큰 쪽이 이기고 진 쪽은 온 곳으로 물러남, 피해 없음) · `8 LAG` 끊긴 함대 명령 1라운드 지연 + 보급 끊긴 함대 -25%(`strand`) · `16 DICE` 주사위 0~2(없으면 0) · `32 UPKEEP` 유지비.
- 전투·중계망·승리 수식은 war.md §5~§7. 고친 점: 기본 **8라운드**(옵션 6/8/12) · 계획 25초(옵션 25/35/50) ·
  점수는 **연결된 허브 수**(동률이면 연결 노드 수 → 함대 합) — 머리줄에서 1초에 읽혀야 한다 ·
  열린 공간에서 피해가 난 노드는 2라운드 동안 건설 불가(`debris`) · 탈락 1회는 회수 투하로 복귀.
- 지도: `m1` 요람(12노드, 2인) · `m2` 얼음 띠(16노드, 3~4인) 손으로. `m3`(22노드, 5~6인)과 생성기는 2차.
  노드에 `vista:'sNNN'`(표시 전용). F1 은 m1 을 7노드로 줄인 `m0`.
- 봇 `SZFR.bot(level)(state, seat, rngf) → orders`: L1 표류자 · L2 개척자. L3 는 2차. 봇의 미리 보기는 **별도 라벨의 주사위**를 쓴다(실제 주사위 미리 알기 금지).
- `state.mods`: 온라인·오늘의 전선은 항상 `null`. 1차에서는 혼자 하기에도 넣지 않는다(공정·단순).
- **개인** 단위의 영속 "구슬 점령·분쟁" 시스템은 **삭제**(자리를 비우면 벌 받는 구조). 전선은 별 3개와 보상(dat)만 남긴다. 연합이 함께 가진 성채를 주말에 다투는 것은 따로 있다 — [SIEGE.md](SIEGE.md)(지면 연합의 혜택만 넘어가고 개인의 것은 그대로).
- 혼자 하기 전선(8라운드 이하, 3~4분):

| 전선 | 지도 | 상대 | 규칙 층 | 목표 |
|---|---|---|---|---|
| F1 앞마당 | m0 | L1 | 이동·점령만 | 허브 과반 |
| F2 얼음 띠 | m1 | L1 | + NET | 연결 승리 |
| F3 문턱 | m1 | L2 | + BUILD | 중계기를 잃지 않고 승리 |
| F4 요람들 | m2 | L2·L2·L1 | + KESSLER·DICE | 1위 |

- 균형 시험 `scripts/frontier/war-sim.mjs`: 좌석 대칭(±4%p)·평균 라운드·눈덩이(6라운드 선두 승률 ≤65%)·교착 <5%·L2>L1 ≥80%. 불변식 속성 시험.
- 온라인 페이지(2차) `frontier-war`: `lpGames.js` `g('frontier-war','board', mp('turn','v2',{seats:[2,6],max:8,late:'takeBot',migr:true,hidden:false,follow:FOLLOW.takeBot}))`,
  `follow_policy.test.mjs` EXPECT 줄. 방장 교체 때 `sub=0` 으로 되돌리고 모두 다시 제출(critique_feasibility 블로커 4). 방장이 주사위를 미리 알 수 있다는 점은 대기실 안내에 솔직히.

## 7. 화면 (shell·stage 담당) — `design/ux.md` 를 아래로 고친다

- 아래 탭 4개: `은하 MAP` · `식민지 COLONY` · `연합전 WAR` · `기지 BASE`(기술·기록 보관소·설정·저장 코드). 잠긴 탭은 자물쇠. COLONY 는 m01 뒤, WAR 는 m03 뒤.
- **은하 지도 = 세로로 긴 여정**(아래 = 지구, 위로 갈수록 멀리). 섹터 띠 8개, 띠마다 대표 장면을 흐리게 깐다. 목적지 = 둥근 그림 메달(축소판) + 별 3개 점. 지금 갈 곳 하나만 맥박.
  세운 거점은 불빛 고리, 거점 사이는 빔(구슬 사슬). DOM + SVG 로 그린다(글자·터치 선명). 연출만 고정 캔버스 한 장.
- 목적지 시트: 위 절반 = 그 장면 전체 그림(세로 그대로), 아래 = 목표 아이콘 2개(목표·변주) + 별 조건 3줄(아이콘+숫자) + `출격`. 문장 금지.
- 결과: 별이 하나씩 켜지고 자원 숫자가 올라간다 → 새 거점 가능하면 그 자리에서 한 번에.
- 제목 화면: 전체 화면 그림 + 조종사(증인) + 큰 `출격` 버튼 하나. 돌아온 사람에게는 살아 있는 것 하나(보급 포드 카운트다운 또는 "거점 3곳 수확 가능").
- 연출 6장면(ux §4): 첫 화면 · 출격 워프 · 거점 세우기 · 중계 빔 연결 · 함대 전투 · 섹터 완료. 전부 탭하면 0.2초에 끝. 화면 전체 흔들림 금지, 번쩍임 알파 ≤0.12(엔진 규칙과 같게).
- **글자 규칙**: 한 화면 60자(한글 기준) 이하. 숫자·아이콘 우선. 긴 글은 기록 보관소 안에서만. 한국어·영어 완비, ja·zh·es·pt 는 화면 글자만(없으면 영어).
- 그림: 카드·메달은 축소판 `/assets/frontier/th/sNNN.webp?v=<지문>`(240×320). 전체 그림은 시트·결과·제목에서 한 번에 한 장. `Image.decode()` 는 0.4초 뒤 그냥 쓴다.
- 소리: WebAudio 합성만(파일 없음). 첫 터치 전에는 소리 없음. `lpBgm` 대상 아님.
- 게임 페이지 공통: `<html lang="ko">`, `lp-ad-policy off`, 빌드 검사·자리 비움 가드 펜스, `siteFooter.js`, 하단 소개 글(`lp-game-about`, 한 화면 아래에서 시작, 접기) — 껍데기는 감독이 만든다.
- 모달 안 버튼은 `pointerdown`/`click` 을 직접 단다(캔버스 부모의 touchstart preventDefault 함정 — 허브에는 그런 부모를 두지 않는다).

## 8. 모듈 API (서로 이것만 믿는다)

```
SZF.V = 1;  SZF.now() → ms;  SZF.lang;  SZF.t(key, vars) → 문자열;  SZF.setLang(code)
SZF.on(ev, fn) / SZF.emit(ev, a)            // 'save' 'lang' 'route'
SZF.data = { SECTORS[8], DEST{id→…}, ORDER[id…], BLOCS{…}, TECH[6], BUILD{…}, FRONTS[4], STORY{…}, ARCHIVE[…], scene(id) → {n,f,a,b,l,i}, thumb(id) → url, full(id) → url }
   SECTORS[i] = {n:1..8, key, name:{ko,en}, scene, live, needStars, jumpPrp, mut?:'dust'|'cold', open:{ko,en}, close:{ko,en}}
   DEST[id]   = {id, n, sec, name:{ko,en}, scene, kind, lean?:'ice'|'foundry'|'obs', xy:[0..100, 0..100 (섹터 띠 안 위치)],
                 mission:{z0, capMs, goal, feat, limits, mods}, stars:[{t,n}…3], brief:{ko,en}}
SZF.save = { get() → 저장 객체(읽기 전용으로 다룬다), commit(fn(s)) , reset(), exportCode(), importCode(str) → {ok, why?} }
SZF.econ = { rates() → {prp,aly,dat /h}, capH(), pending(now) → {prp,aly,dat,full:bool}, collect(now) → 받은 양,
             canFound(id) → {ok, cost, kinds[]}, found(id, kind), upCost(id) → {aly,prp}|null, upgrade(id),
             techState() → [{id, own, cost, locked}], buyTech(id),
             pods(now) → {n, nextMs}, claimPods(now) → 받은 양,
             stars(id) → 0..3, totalStars(), sectorState(n) → 'open'|'ready'|'locked'|'soon', openSector(n),
             contract(id, opts) → contract, applyResult(result) → {won, gained:{prp,aly,dat}, newStars, first, unlocked:[…]},
             starsOf(id, result) → [0|1,0|1,0|1], daily(now) → {id, done}, drainClassic(now) → 받은 dat }
SZF.L(obj{ko,en,…}) → 지금 언어 문자열(없으면 en → ko);   SZF.i18n.add({ko:{key:str}, en:{…}, ja?, zh?, es?, pt?})   // 화면 모듈이 자기 문자열을 등록
SZF.audio = { sfx(name), setMute(b) }       SZF.ads = { slot(id, ctx) → Promise }
SZF.stage = { mount(el), show('title'|'map'|'none'), refresh(), focus(id), onNode(fn(id)), vista(sceneId|null), fx(name, opts) → Promise }
SZF.flight = { launch(id, opts) → Promise<result|null>, classic() (페이지 이동), preload() }
SZF.war   = { open({mode:'front'|'skirmish', front?, map?, seats?, bot?, rounds?}) → Promise<{won, rank, stars}> }
SZFR      = { MAPS, RULE:{NET:1,BUILD:2,KESSLER:4,LAG:8,DICE:16,UPKEEP:32,ALL:63}, newGame(opts), legal(state,seat) , valid(state,seat,orders) → orders,
              resolve(state, ordersBySeat, rngf) → state', net(state) → 연결 정보, score(state) → [..], winner(state), preview(state,seat,order) → 'win'|'even'|'lose',
              bot(level) → fn(state, seat, rngf) → orders, rng(seed) → label → () → [0,1) }
```

## 9. 품질 문턱 (감독 검수 기준)

- 채팅 링크로 처음 온 사람이 **10초 안에 감탄**하고, 읽지 않고도 무엇을 누를지 안다. 첫 90초 안에: 비행 → 구슬 점등 → 첫 거점 불빛.
- 폰 세로 360×640 에서 가로 넘침 0, 터치 44px 이상, 콘솔 오류 0. 저사양에서 끊기지 않는다(지도는 변할 때만 다시 그림).
- 스페이스-Z 기존 판의 결정성·기록·시작 화면 버튼 수는 그대로.
- 실존 상표·인물 0. 화면 전체 흔들림 0. 과금 0.
