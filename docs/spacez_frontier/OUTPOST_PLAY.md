# 개척지 놀이 3종 — 통합 설계서 (오늘의 지층 · 보급 포드 착륙 · 탐사차 길 긋기)

작성: 통합 감독 (2026-12-12). 대상: `scripts/frontier/src` 의 개척지 층(22·36·37·45~51)과 새 파일들.
원천 문서: [OUTPOST.md](OUTPOST.md) §2·3·4·5·10, [outpost_balance.md](outpost_balance.md).

이 문서가 세 놀이 설계서의 **상위**다. 아래 1~7절(공통 결정·계약)과 8절(세 설계서 전문)이 어긋나면 **1~7절이 이긴다**.
8절의 세 설계서는 이 문서의 결정에 맞게 고쳐 놓았다(수치·이름·파일). 고친 곳은 0절에 한 줄씩 적었다.

---

## 0. 감독이 세 설계서에서 바꾼 것

| # | 바꾼 것 | 이유 |
|---|---|---|
| 1 | 입구는 세 놀이 모두 **작전판 단추 하나**. 설계서마다 있던 입구 단추(지층 손놀이 줄 단추·포드 칩·탐사차 `E.aRv`)를 모두 뺐다 | 320px 작업 바가 이미 꽉 찼다(1.2절 계산) |
| 2 | 저장 키 충돌 해소: 탐사차 `rd rf r0 r1 r2` → **`rv_d rv_f rv_0 rv_1 rv_2`**. 공용 키 **`pk_d`**(키트 하루 1개 문) 추가. 총 20개 평평한 숫자 키, `bs.v` 는 1 그대로 | 이름 충돌(`rd`·`r0` 는 너무 흔함)과 키트 과잉 방지 |
| 3 | **하루 키트 총량 = 세 놀이 합쳐 1개**(`pk_d`). 막히면 각자 합금으로 바꿔 준다 | 키트 하나 ≈ 합금 45. 탐사차가 단독으로 하루 1개를 줄 수 있었다 |
| 4 | 보상 수치를 낮췄다(3절): 지층 별3 24→16, 포드 합금 10+2lv→8+lv, 탐사차 표본 6~9→4~6, 자료 하루 합계 ≤ 4 | 합산이 Lv1 코어 하루 산출의 70~80% 라 '부수입'이 아니었다 |
| 5 | 하루 경계 규칙 통일: 포드·탐사차는 `SZFO.play.clampDay`(앞서간 저장은 최대 하루만 인정). 지층은 마스크 규칙 유지 | 탐사차는 '리셋', 포드는 '묶기'로 달랐다 |
| 6 | 파일 번호 재배정(5절). 규칙·저장 거래는 각 놀이 전용 파일 `38-*-logic.js` 로 뺐다 | 36·37·22 를 세 사람이 동시에 고치면 충돌한다. 감독 지시 5의 "같은 파일을 둘이 쓰지 않는다"를 지키려는 구조 변경 |
| 7 | `POD`·`DAILY`·`RV` 표는 22 가 아니라 각 놀이의 logic 파일 안에 둔다 | 위와 같은 이유. 22 는 그대로 |
| 8 | 아틀라스 격자는 **8×5**(행 2개 추가). 칸표 확정(4.4절) | 세 설계서가 모두 같은 새 줄을 요구했다 |
| 9 | 번역 키 충돌 해소: 탐사차의 `op.ui.rover`·`op.why.*` 재정의 삭제 → `op.rv.w.*` | 45 의 `op.ui.*`·`op.why.*` 와 겹친다 |
| 10 | 모든 놀이의 `open` 서명을 `open(id, opts)` 로 통일, 모든 ops 에 `card(id, now)` 를 요구 | 작전판이 세 놀이를 같은 모양으로 부르려고 |
| 11 | 지층 별 판정용 `g2`·`minTap` 등 숫자는 그대로. 단 보상 열만 3절 값으로 바꿨다 | |

---

## 1. 입구 UI — 작전판

### 1.1 결정

- 작업 바(`E.act`)에 단추 **하나**를 더한다: `E.aBd`, 이름 "작전판 / Missions", 아이콘은 기존 공용 `SZF.icon('chal')`(새 아이콘을 만들지 않는다. 아틀라스 소유자가 나중에 `ICON.board` 를 만들면 한 줄로 바꾼다).
- 단추를 누르면 **작전판 시트**(`SZF.opBoard`, 파일 `56-opboard.js/css`)가 열린다. 카드 세 장: 오늘의 지층 · 보급 포드 · 탐사차.
- 카드를 누르면 시트가 닫히지 않고 그 위에 놀이 층(`ui.screen` 의 `szf-hs-layer`)이 뜬다. 놀이를 닫으면 시트로 돌아온다(카드 상태가 바로 갱신된다). 시트는 ✕·바깥 단추·Esc 로 닫는다.
- 작은 장식 신호(비상호작용, `pointer-events:none`, `aria-hidden`): ① 포드가 오늘 아직 안 내렸으면 지평선 위에서 **포드 비콘**이 1.6초 주기로 깜박인다. ② 탐사차가 오늘 아직 안 나갔으면 허브 옆에 **작은 탐사차**(기존 `rover` 칸)가 서 있다. 둘 다 `E.fin`(땅 위 한 겹, 밤빛 `E.nite` 와 같은 부모)에 붙고 칸 탭을 가로채지 않는다. `ui.calm` 이면 깜박임 없이 정지 그림. **이것은 2순위 구현**이다(작전판이 먼저, 장식은 마지막).
- 놀이 모듈이 아직 없거나 `open` 이 없으면 그 카드는 숨긴다(놀이를 하나씩 배포할 수 있게).

### 1.2 320px 작업 바에 들어가나 (실측 계산)

현재 `.szf-op-act`: 좌우 패딩 10, 간격 6, `stock` 44, 손놀이 단추 48×3(지층·햇빛·수확, 수확은 작물이 생기기 전엔 숨김), 되돌리기 칩, `collect`(flex:1).

| 폭 | 현재(수확 숨김) | 단추 하나 추가(수확 숨김) | 추가(수확 보임) |
|---|---|---|---|
| 360 | collect = 340−44−96−18 = **182** | 182−54 = **128** | **74** |
| 320 | 300−44−96−18 = **142** | 142−54 = **88** | **34 (불가)** |

`collect` 는 아이콘 + 자원 3종 + 시간이라 최소 폭이 약 96 이다. 그래서 **≤ 359px 에서만** 다음을 적용한다(45 소유자가 CSS 로):

- `.szf-op-act` 패딩 6, 간격 4. `stock` 36(아이콘+숫자만), 모든 `.szf-op-a` 44.
- 이때 320 의 collect = 308−36−44×4(176)−5×4(20) = **76**(수확·작전판 모두 보일 때 최악). 76 에서는 `collect .cs` 가 **가장 큰 자원 하나**만 보인다(`.tm` 시간 글자는 감춤). 모든 단추가 44 이상이라 탭 대상 규칙은 지킨다.
- 가로 폰(`.szf-op.wide`)은 이미 `flex-wrap` 이라 영향 없음.
- 45 소유자는 `outpost-board.steps.mjs` 12.2 로 320×568 에서 단추 6개가 모두 보이고 겹치지 않는지 잰다. 안 들어가면 최후 수단으로 `stock`(키트 칩)을 작전판 시트 머리로 옮긴다(키트 수는 시트에서도 보인다).

### 1.3 시트 DOM·CSS 스케치

```html
<div class="szf-bd">                      <!-- 시트. 아래에서 올라옴, max-height:80%, 세로 폰 폭 100% -->
  <button class="szf-bd-x" aria-label="닫기">✕</button>      <!-- 44x44 -->
  <div class="szf-bd-hd"><b>작전판</b><span class="szf-bd-until">9시간 뒤 새 판</span></div>
  <div class="szf-bd-list">
    <button class="szf-bd-card" data-play="daily" data-st="ready|doing|done|wait" data-new="1">
      <i class="ic">…</i>                                       <!-- 48x48 아이콘: vein / pod / map -->
      <span class="tx"><b>오늘의 지층</b><em class="st">★★☆ 오늘 완료</em></span>
      <span class="rw"><u data-r="aly"></u><u data-r="dat"></u></span>   <!-- 보상 힌트 아이콘 1~3개 -->
      <i class="bd"></i>                                        <!-- 오늘 아직 안 한 점(있으면) -->
    </button> ×3
  </div>
</div>
```
- 카드 높이 84, 간격 8, 시트 머리 44 → 320×568 에서 `44+3×84+2×8+패딩 24 = 336 ≤ 568`. 가로 폰(≥ 560 폭)에서는 카드 3장이 한 줄(높이 130).
- 카드는 **진짜 `<button>`**(`ui.press`). 시트는 `H.shell` 이 아니라 가벼운 `ui.screen({cls:'szf-bd-layer'})`.
- 글은 카드당 이름 + 상태 한 줄뿐. 설명문 없음(UI 밀도 원칙).

### 1.4 카드가 보이는 상태 (각 ops 의 `card()` 가 돌려준다, 7.4절)

| state | 뜻 | 상태 줄 | 보상 힌트 |
|---|---|---|---|
| `ready` | 오늘 아직 안 만졌다 | 지층: `NEW`(튜토리얼 전) 또는 `★ 3`(오늘 판) · 포드: `3/3` · 탐사차: `0/3` | 받을 수 있는 자원 아이콘(지층: 합금·자료 / 포드: 합금·추진제·물 중 오늘 짐 종류는 모름 → 합금·추진제·자료 / 탐사차: 합금·추진제·자료) |
| `doing` | 오늘 일부 했고 더 할 수 있다 | 포드 `2/3`, 탐사차 `1/3 ★★` | 같음 |
| `done` | 오늘 몫 끝 | `✓ ★★☆` + `N시간 뒤` | 아이콘 흐림 |
| `wait` | 지금은 못 함(포드 0대) | `내일` + `N시간 뒤` | 없음 |

- `done`/`wait` 이어도 카드는 눌린다(연습·다시 하기·구경). 보상은 0 이라는 것을 놀이 안에서 말한다.
- "N시간 뒤"는 UTC 자정까지: `SZFO.play.untilMs(now)`. 한국 시각 09:00 에 바뀐다. 요일 이름은 화면에 쓰지 않는다.

### 1.5 배지가 세는 것

작전판 단추의 숫자(`.dt`, 기존 `.szf-op-a .dt` 스타일 재사용) = **오늘 아직 한 번도 만지지 않은 놀이의 수 (0~3)**.

| 놀이 | "만지지 않음" 조건 |
|---|---|
| 지층 | `dyf == 0`(튜토리얼 전) **또는** 오늘 보상을 아직 안 받음(`!claimed`) |
| 포드 | 오늘 `pod_dn == 0` (UTC 날짜가 바뀌었으면 0 으로 본다) |
| 탐사차 | 오늘 슬롯 0 이 `done` 아님 |

- 한 번이라도 하면 그 놀이는 숫자에서 빠진다. 세 놀이를 다 만지면 숫자가 사라지고, **다음 UTC 날**에 다시 3 이 된다. 항상 켜져 있는 점이 아니다.
- 숫자 0 이면 `.dt` 는 비어 숨는다(`:empty{display:none}`).
- 배지 계산은 읽기 전용이며 5초 캐시(`SZF.outpostOps.board(now)` 한 곳, 7.4절).

### 1.6 첫 사용·튜토리얼과의 관계

- **(운영 감독 확정 2026-12-12 — 통합 감독의 1024 를 바꿨다)** 작전판 단추는 **튜토리얼 비트 `plant`(16)이 켜진 뒤**(첫 씨앗을 심은 뒤)부터 보인다: `(bs.tut & 16) !== 0`. `tutSkip` 은 `OPEN_BITS = 2047` 이라 건너뛴 사람도 즉시 보인다. 이유: 운영자의 요청이 '다양한 놀이'였는데 1024(네 막대 균형)까지 숨기면 처음 5분 넘게 아무도 못 본다. 씨앗을 심고 90초를 기다리는 때가 다른 놀이를 권하기 가장 좋은 때다. 손가락 안내가 아직 도는 동안(비트 1024 꺼짐)에는 단추가 **조용히** 있다 — 맥박·`NEW` 강조 없이 배지 숫자만. 안내 유령은 계속 자기 대상을 가리킨다(작전판이 유령을 가리지 않는지 12번 대본이 잰다).
- 어두운 곳(φ<0.5)은 손가락 안내가 없다(`tutNext` 가 null). 비트 16 은 씨앗을 심을 때 켜지므로 기준은 같다.
- 맥박(`pulseBtn`)은 **비트 1024 가 켜진 뒤** 처음 보는 세션에서 한 번만(저장하지 않음, `sessionStorage.szf_bd_seen`).
- 카드마다 "처음"(지층 `dyf==0`, 포드 `pod_tu==0`, 탐사차 `rv_f==0`)이면 작은 `NEW` 점이 붙는다. 순서를 강제하지 않는다. 각 놀이의 첫 사용 안내(손가락 유령·튜토리얼 판)는 그 놀이 안에서만 일어난다.
- 첫 개척지가 없는 새 플레이어: 개척지 화면 자체가 없으므로 작전판도 없다. 허브에는 아무 변화가 없다.

### 1.7 콜로니 카드 점·제목 줄(live line)

**하지 않는다.** 이유: 세 놀이는 매일 3종이 새로 열리므로 점을 켜면 사실상 항상 켜진다.

- `SZF.outpostOps.anyReady()`·`live()`·콜로니 탭 점(`43-meta.js:239-240`)·`41-flow.js` 의 `liveLine()` 은 **손대지 않는다**. `daily.ready()` 같은 함수를 `anyReady` 에 넣지 않는다.
- 놀이 상태의 신호는 개척지 화면 안(작전판 배지·장식)에만 있다.
- 운영자가 나중에 원하면 쓸 수 있는 규칙(구현하지 않음): "오늘 세 놀이 중 하나라도 아직 안 했고, 그 사람이 최근 3일 안에 작전판을 열어 본 적이 있을 때만, `liveLine` 맨 끝 순위로 하루 한 번". 구현하려면 `bd_seen` 같은 추가 키가 필요해 이번 범위에서 뺐다.

---

## 2. 저장

### 2.1 결정: `bs.v` 는 올리지 않는다 (v 1 + 선택 키)

코드에서 확인한 것:
- `36-outpostrules.js:749` `safeExtra`: 알려지지 않은 키는 **숫자(유한)·불린·64자 이하 문자열만** 통과, 객체·배열은 삭제. `sanitize` 의 `default` 가지(`:820`)와 `cleanBase` 의 `default` 가지(`:855`)가 이것을 쓴다. 키 이름은 16자 이하, `__proto__`·`constructor`·`prototype` 은 버린다.
- `sanitize` 첫머리: `bs.v > V` 면 **저장을 손대지 않고 그대로** 돌려준다. 즉 새 버전이 쓴 저장을 옛 페이지가 읽으면 읽기 전용에 가깝게 얼어붙는다(`tx` 도 `(x.bs.v|0) > z.V` 이면 `none` 으로 실패).
- `37-outpostops.js` `put()` 은 `Object.assign({}, bs)` 로 복사하므로 모르는 키를 보존한다.

그래서:
- **옛 캐시 페이지(우리 놀이 코드가 없는)가 저장을 한 번 쓸 때**: 평평한 숫자 키는 `safeExtra` 를 통과해 그대로 남는다. 범위 검사는 못 하지만 값은 보존된다. 객체로 만들었다면(예: `bs.dy={…}`) 이 순간 지워져 같은 날 보상을 다시 받고 연속이 0 으로 돌아간다. **그래서 모든 새 필드는 평평한 숫자다.**
- **`bs.v` 를 2 로 올리면**: 옛 페이지가 `tx` 에서 `none` 으로 실패해 개척지를 더는 못 쓴다(캐시가 옛 JS 를 잡고 있는 모바일에서 실제로 일어난다 — 3중 에어백이 있어도 한 번은 일어난다). 얻는 것은 없다(마이그레이션할 옛 모양이 없다).
- 결론: **`bs.v` = 1 유지, 20개 평평한 숫자 키, 읽을 때 기본값으로 채움**. `MIG` 도 필요 없다.
- 전쟁 페이지(`frontier-war`)는 22·36·37 을 싣지 않는다. 저장은 코어 경로로만 지나가므로 이 키들은 손대지 않고 보존된다 — 시험이 확인한다(6.1절 `outpost-play.test.mjs`).

### 2.2 키 전체표 (`bs` 직속, 이름 16자 이하, 값은 모두 `number`)

| 놀이 | 키 | 범위 | sanitize | 기본 | 뜻 |
|---|---|---|---|---|---|
| 공용 | `pk_d` | 0..1e6 | `cleanInt` | 0 | 놀이에서 키트를 마지막으로 준 UTC 날 번호 |
| 지층 | `dyd` | 0..4,000,000 | `cleanInt` | 0 | 마지막으로 보상 받은 날 |
| | `dyn` | 0..100000 | `cleanInt` | 0 | 누적으로 끝낸 날 수 |
| | `dys` | 0..`dyn` | `min(dys,dyn)` | 0 | `dyd` 시점의 연속 |
| | `dyb` | `dys`..`dyn` | `max(dyb,dys)`, ≤`dyn` | 0 | 최고 연속 |
| | `dym` | uint32 | `(v>>>0)` | 0 | 최근 32일 받음 마스크 |
| | `dyq` | 0..3 | 클램프 | 0 | 마지막 별 |
| | `dyf` | 0\|1 | 0/1 | 0 | 튜토리얼 끝냄 |
| 포드 | `pod_n` | 0..1e6 | `cleanInt` | 0 | 착륙 끝낸 포드 수(씨앗) |
| | `pod_d` | 0..1e6 | `cleanInt` | 0 | 마지막으로 센 UTC 날 |
| | `pod_dn` | 0..3 | `cleanInt` | 0 | 그날 지급한 착륙 수 |
| | `pod_kd` | 0..1e6 | `cleanInt` | 0 | 키트를 마지막으로 준 날 |
| | `pod_dd` | 0..2 | `cleanInt` | 0 | 그날 받은 자료(상한 2) |
| | `pod_st` | 0..9 | `cleanInt` | 0 | 연속 쿵 수 |
| | `pod_tu` | 0\|1 | 0/1 | 0 | 연습 비행 끝냄 |
| 탐사차 | `rv_d` | 0..1e6 | `cleanInt` | 0 | 슬롯 상태가 속한 UTC 날(0=없음) |
| | `rv_f` | 0..1e6 | `cleanInt` | 0 | 처음 `go` 한 날(첫 판 쉬운 판용) |
| | `rv_0` `rv_1` `rv_2` | 0..2^24−1 | 정수·범위, 필드 검사 실패 시 0 | 0 | 슬롯별 기록(24비트 팩) |

- 접두어가 겹치지 않는다: `pk_` · `dy` · `pod_` · `rv_`. 기존 키(`v kit kc gift nb fk hv hvk ar tut b`)와도 안 겹친다.
- `pod_dd` 범위는 0..2 로 줄였다(자료 하루 상한 2, 3절).
- `sanitize` 에 `case` 를 20개 명시하고 `emptyBs()` 에도 기본값을 넣는다(`default` 가지는 범위 없이 복사하기 때문에 명시가 필요). `core.test.mjs` 의 `emptyBs` 기대값도 같이 고친다.
- 저장 크기: 20개 × 약 12바이트 = 240바이트. 17곳 가득 찬 `MAX_CODE`(120,000) 시험이 이미 있다 — 시험에 새 키를 더해 다시 본다.

### 2.3 하루 키 — 모든 놀이 공통

```
SZFO.play.dayOf(ms)  = (isFinite(ms) && ms >= 0) ? Math.floor(ms / 86400000) : -1     // UTC 날 번호. 1970-01-01 = 0
```
- 기존 `SZF.util.dayNum`(기기 로컬 달력)은 **쓰지 않는다**. 경계는 UTC 00:00:00.000(한국 09:00).
- `-1` 이면 모든 `finish/done/go/start` 가 `why:'day'` 로 실패하고 저장은 불변.

### 2.4 시계가 거꾸로 갈 때 — 놀이별 규칙

| 놀이 | 저장된 날이 오늘(`dn`)보다 앞설 때 | 결과 |
|---|---|---|
| 포드 | `pod_d > dn+1` → `pod_d = dn+1` 로 묶는다(카운터는 유지) | 잠금은 최대 1일. 0 으로 풀리지 않는다 |
| 탐사차 | `rv_d > dn+1` → **`rv_d` 를 `dn+1` 로 묶는다**(슬롯 기록 유지, `SZFO.play.clampDay`). 날은 `max(묶인 값, dn)` | 최대 1일만 내일 판을 하게 되고 보상 중복 없음 |
| 지층 | 날마다 받음 마스크(`dym`)로 판단. `dyd−dn ≥ 31` 이면 `dyd/dym/dys` 만 0 으로 되돌림(`dyn`·`dyb` 유지) | 그 날 비트가 0 이면 보상, 1 이면 `rewarded:false` |

```
SZFO.play.clampDay(stored, dn) = stored > dn + 1 ? dn + 1 : stored
```
- 탐사차는 설계서의 `rd !== day` 리셋을 이 규칙으로 바꿨다(0절 5번).
- 시계를 앞으로 돌려 매일 받는 길은 서버 없이 못 막는다(코어 `claim` 과 같은 수준). 하루 상한과 `pk_d` 가 피해를 가둔다.

---

## 3. 보상 예산

기준(코어 경제, [outpost_balance.md] 와 `22-outpostdata.js`): `CAP_PER_LV = {prp:6.4, aly:4.8, dat:2.4}`/h·레벨, 수령 창 12시간 → 코어 한 번 수령 상한 Lv1 합금 57.6·추진제 76.8, 하루 두 번 비우면 Lv1 합금 115·추진제 154. Lv3 은 345·461, Lv5 는 576·768. 키트 1개 ≈ 합금 45(환산).

### 3.1 최종 수치

| 놀이 | 항목 | 값 |
|---|---|---|
| 지층 | 튜토리얼(평생 1회) | 합금 8 |
| | 자동 풀이 | 합금 6 |
| | ★1 / ★2 / ★3 | 합금 8 / 12+`bonus` / 16+`bonus` · ★3 은 자료 1 |
| | `bonus`(★2 이상만) | 월~수 0 · 목금 3 · 토일 6 |
| | 키트 | 누적 `dyn` 이 7의 배수가 되는 날. 하루 키트 문(`pk_d`)이 막히거나 재고 6 이면 합금 +20 |
| 포드 | 짐 양(쿵 기준) | 합금 `8+lv`, 추진제 `6+lv`, 물 20+식량 6 (확률 40/30/30) |
| | 등급 배율 | 쿵·자동 ×1 · 부드러움 ×1.25 · 완벽 ×1.5 (내림) |
| | 자료 | 부드러움 1, 완벽 2. **하루 상한 2** |
| | 키트 | 완벽 + 3일에 1개(`pod_kd`) + 하루 키트 문. 막히면 합금 +15 |
| | 하루 | 3대 |
| 탐사차 | 표본 1개 줍기 | 암석 → 합금 `RV.aly`(sec1~5: 4·4·5·5·6) / 얼음 → 추진제 `RV.prp`(4·5·5·6·7) |
| | 옛 기록판 | 자료 1(하루 계정 전체 1회) |
| | ★2 이상 | 열린 개척지에 물 8 + 식량 3 (저장 상한까지) |
| | 자동 | 줍은 표본의 절반(내림): 합금 2·2·2·2·3 / 추진제 2·2·2·3·3 |
| | ★3 키트 | 그 슬롯 첫 두 번 ▶ 안 ★3 + 하루 키트 문. 막히면 합금 +12 |
| 공용 | 하루 키트 | **세 놀이 합쳐 1개**(`pk_d`) |
| | 하루 자료 | 지층 1 + 포드 2 + 탐사차 1 = **최대 4** |

### 3.2 하루에 받을 수 있는 양 (합금 / 추진제 / 자료 / 키트)

| 구분 | 합금 | 추진제 | 자료 | 키트 |
|---|---|---|---|---|
| **최소** (한 번씩 해 보고 자동만 누른 날, Lv1·sec3) | 지층 6 + 포드 3대 기대 ≈ 6.8(쿵 배율 1, 기대값) + 탐사차 자동 1슬롯 ≈ 4 = **≈ 17** | 포드 ≈ 4.2 + 탐사차 ≈ 2 = **≈ 6** | 0 | 0 |
| **보통** (손으로 하고 별 1~2, 포드는 부드러움 위주) | 지층 12 + 포드 ≈ 13.7(Lv1) + 탐사차 ≈ 15 = **≈ 41** | 포드 ≈ 8.0 + 탐사차 ≈ 15 = **≈ 23** | 포드 2 + 지층 0~1 + 탐사차 1 = **≈ 3** | 평균 ≈ 0.3 |
| **최대** (이론 상한 — **지은 뒤 다시 계산**, 10절. 모든 포드가 합금 짐+완벽, 지층 ★3 토일, 탐사차 sec5 ★3, 키트 문이 닫혀 '대신 합금'까지 받은 날) | 지층 22(어제 판까지 받으면 +22, 받은 판 누적이 7의 배수면 +20) + 포드 3×13+15 = 54 + 탐사차 3×6+12 = 30 → **106**(어제 판 포함 128, 일곱째 판까지 겹치면 148, Lv5 포드면 +18). 키트 열은 문이 열린 날의 값이라 합금 최대 날과 같은 날이 아니다 | 3×floor(7×1.5)=30 + 21 = **51**(Lv5 69) | **4**(어제 판까지 받은 날 5) | **1** |

- "최대"의 포드 합금 39 는 세 포드가 모두 합금 짐이고 모두 완벽일 때라 확률이 0.1% 도 안 된다. 실제 상위 5%는 "보통"의 1.5배 안팎이다.
- 키트 평균: 지층 1/7 일 + 포드 완벽·3일 문 ≈ 0.07 + 탐사차 ★3(첫 두 번) 문 ≤ 하루 1 — 합쳐 **하루 최대 1**(`pk_d`), 보통은 0.3.

### 3.3 코어 경제와의 비교 (Lv별 "보통" ÷ 코어 하루 산출)

| 코어 Lv | 합금 보통 | 코어 합금/일 | 비율 | 추진제 보통 | 코어 추진제/일 | 비율 |
|---|---|---|---|---|---|---|
| 1 | 41 | 115 | **35%** | 23 | 154 | 15% |
| 3 | 44 | 346 | 13% | 25 | 461 | 5% |
| 5 | 47 | 576 | 8% | 28 | 768 | 4% |

(이 비율은 `node -e` 로 다시 계산했다. 최대 상한은 지은 뒤 기준으로 Lv1 합금 92%(106÷115), Lv3 31%, Lv5 21% — 세 놀이를 하루도 빠짐없이 전부 완벽하게 했을 때의 이론값이다.)
- 초반(Lv1)에는 눈에 띄는 보탬이고 후반에는 부수입이다. 목표 "코어의 대체가 되지 않는다"를 만족한다.
- 감독 결정: **세 놀이 합쳐 하루 자료 ≤ 4**, **키트 하루 ≤ 1**. 이 둘이 파밍의 진짜 상한이다.
- 설계서의 숫자와 달라진 곳: 지층 별3 합금 24+→16+, 포드 짐 `10+2lv`→`8+lv`·`8+2lv`→`6+lv`, 자료 하루 4→2, 탐사차 표본 6~9→4~6(추진제 7~11→4~7), 키트 하루 1(단독)→공용 1.
- 물·식량은 개척지 창고 상한(`waterBase 40`+탱크, `foodBase 60`+거주)까지만 들어간다. 가득 차 있으면 0 이다.
- 시한 보너스(조율 같은 시간제 효과)는 어느 놀이도 쓰지 않는다. 정산 코드(`advance`)를 건드리지 않기 위해서다. (2026-12-14: 이 세 놀이는 여전히 그렇다. 시한 효과는 네 번째 조각의 '황금 수확' 풍작 하나뿐이고, 그 규칙과 정산 분할 지점은 [OUTPOST_YARD.md](OUTPOST_YARD.md) 5.4 에 있다.)
- 균형이 어긋나면 손잡이는 각 logic 파일의 표(`DAILY.reward`·`POD.eco`·`RV[sec]`)뿐이다. 화면은 숫자를 모른다.

---

## 4. 공유 코드

### 4.1 `SZF.opHand` (48-opsurvey.js, 변경 금지·재사용)

| 이름 | 하는 일 | 쓰는 곳 |
|---|---|---|
| `shell(L, id, v, cls)` | 층 뼈대: 하늘 그림·팔레트 변수 `--hs-g --hs-r`·`.hs-wrap`. `{root, wrap, sky}` | 세 놀이 |
| `xBtn(fn)` | 닫기 44px 단추 | 세 놀이 |
| `btn(kind, iconName, label, fn)` | 큰 단추 `.hs-btn` (kind `''\|'gold'\|'cy'`) | 힌트·자동·다음 |
| `size(L)` | `{w,h,wide}` 층 본문 크기·가로 여부(`h<520 && w>h`) | 칸 크기 공식 |
| `mkFx(host)` | 입자·링·팝 캔버스. `burst(x,y,kind,n,o)`. 종류 `spark dust leaf drop glint crys coin ring` | 지층·탐사차 |
| `finger(host)` | 손가락 유령 `{el, tap, drag, stop, destroy}` | 세 놀이 |
| `pop(e, a)` / `wiggle(e)` | 요소 하나의 튕김·떨림(`ui.calm` 이면 무시) | 세 놀이 |
| `sfx(name)` / `pick(i)` / `sfxOp(name)` | 소리. `pick(i)` = 오름 음계(최대 8) | 세 놀이 |
| `hap(ms)` | 진동(calm 이면 무시) | 세 놀이 |
| `deny(why)` | 실패음 + `op.why.<why>` 토스트. 새 `why` 는 쓰지 않는다 | 필요할 때만 |
| `el(tag, cls, html)` `clamp` `rnd` `ic(name, px)` | 작은 도우미 | 세 놀이 |
| `SND` | 소리 표(`opHPick1..8 opHThud opHWipe2 opHSnap opHSweep opHDing opHFail opHPop` 등 — **확인했다**) | 지층·탐사차 |

층을 여는 틀은 `ui.screen({cls:'szf-hs-layer', onClose})` 와 `L.closed`(Promise) — 48 의 `open()` 이 본보기다. 같은 놀이가 이미 열려 있으면 그 핸들을 돌려준다.

### 4.2 `SZF.outpostFx` (47-outpostfx.js)

`names`, `SND`, `sfx(name)`, `haptic(ms)`, `pop(el, amt)` 등과 입자 함수. 개척지 화면의 칸 위 연출용이다. 손놀이 층은 `opHand` 를 쓰고, 이 값을 건드리지 않는다.

### 4.3 새 소리·새 입자 — 각자 자기 파일 안에서

- **48·47 은 수정하지 않는다.** 포드는 `opPd*` 소리 12개를 **54-oppod.js 안에서** `SZF.audio.add({...})` 로 직접 등록한다(48 의 `register()` 와 같은 방식: `a.add(SND)`). 48 의 `SND`·`FALL` 은 건드리지 않는다.
- 포드는 진공 입자(공기 저항 0)가 필요하다. 48 의 `mkFx` 는 모든 종류에 `drag` 가 있어 쓸 수 없으므로 **포드 파일 안에 자기 입자 풀**(상한 120, `ui.lo` 40)을 둔다. 새 입자 종류를 48 에 넣지 않는다.
- 지층·탐사차는 기존 `mkFx` 종류만 쓴다.

### 4.4 그림 도우미와 아틀라스 칸표 (확정)

`SZF.opArt`(46): `icon(name, px)`, `sprite/CELLS/GRID/ANCHORS`(기존 API). 새 칸은 `OP_CELLS` 울타리에 들어가고 **아틀라스 소유자만** 쓴다. 놀이 코드는 `OP_CELLS` 이름을 읽기만 하며, 칸이 없거나 이미지가 못 받아졌으면 각자의 코드 폴백을 그린다.

`OP_GRID = {cols:8, rows:5, cell:64}` (현재 8×3, 24칸 가득 → 행 2개 추가, 새 칸 16자리 중 14자리 사용):

| 줄 | 열 | 이름 | 크기 | 놀이 | 무엇 | 각도 |
|---|---|---|---|---|---|---|
| 3 | 0 | `podS` | 1×1 | 포드 | 보급 포드 옆모습(캡슐·다리 셋·안테나·빈 검은 얼굴판·노즐) | **옆면 정사영**(윗면 8° 정도) |
| 3 | 1 | `podBent` | 1×1 | 포드 | 쿵 뒤 찌그러진 포드 | 옆면 |
| 3 | 2 | `podOpen` | 1×1 | 포드 | 뚜껑 열린 포드(짐칸 보임) | 옆면 |
| 3 | 3~4 | `padS` | **2×1** | 포드 | 착륙 데크 옆모습(낮은 원반+양끝 비콘 기둥+허브 지지대) | 옆면 |
| 3 | 5 | `crAly` | 1×1 | 포드 | 합금 상자 | 옆면 |
| 3 | 6 | `crPrp` | 1×1 | 포드 | 추진제 통 | 옆면 |
| 3 | 7 | `crWet` | 1×1 | 포드 | 물·식량 상자 | 옆면 |
| 4 | 0 | `gem` | 1×1 | 지층 | 위로 솟은 육각 결정 군집(큰 기둥 1+작은 2, 청록-자수정 코팅 재질) | 3/4 위 |
| 4 | 1 | `rvr_s` | 1×1 | 탐사차 | 탐사차 옆면(왼쪽 보기, 6바퀴·패널·안테나·전조등) | 3/4 옆 |
| 4 | 2 | `rvr_p` | 1×1 | 탐사차 | 접이 팔을 뻗어 줍는 자세 | 3/4 옆 |
| 4 | 3 | `smp_rock` | 1×1 | 탐사차 | 청회색 결정 암석 | 3/4 위 |
| 4 | 4 | `smp_ice` | 1×1 | 탐사차 | 청록 얼음 덩어리 | 3/4 위 |
| 4 | 5 | `smp_chip` | 1×1 | 탐사차 | 반쯤 묻힌 금색 옛 기록판 | 3/4 위 |
| 4 | 6~7 | (비움) | | | 다음 조각용 예비 | |

- 기존 예약칸 `pod`·`rover`·`crate`(4~6,2)는 3/4 위 시점이라 포드 옆모습과 안 맞는다. 그대로 두고 포드는 쓰지 않는다. 탐사차는 `rover`(5,2)를 위·아래 이동 정면으로 재사용한다(탐사차 설계서 10절).
- 작전판의 장식 탐사차(1.1절)도 `rover`(5,2)를 쓴다 — 새 칸 불필요.
- `OP_CELLS` 에 `rock2` 와 `crate` 가 같은 (6,2) 를 가리킨다. 아틀라스 소유자가 눈으로 확인해 `rock2` 그림이 상자라면 `rock2` 를 `OP_CELLS` 에서 지우거나 올바른 칸으로 고친다(탐사차 능선은 `rock` 하나 + 해시 반전으로 간다).
- 절차: `scripts/blender/frontier_outpost.py` 에 장난감 함수를 더한다(AgX 금지·Standard) → `python scripts/frontier/outpost_atlas.py`(`OP_V`·`OP_CELLS`·`OP_ANCHORS` 울타리를 스크립트가 다시 씀 — 손으로 고치지 말 것, 주소에 빌드 스탬프 금지, 지문만) → `rows` 는 스크립트가 `OP_GRID.rows` 로 쓴다.
- 새 아이콘은 만들지 않는다(1.1절).

### 4.5 공용 순수 함수 `SZFO.play` (36-outpostrules.js, 기초 담당)

```
SZFO.play.dayOf(ms)            → int            // 2.3절
SZFO.play.clampDay(stored, dn) → int            // 2.4절
SZFO.play.untilMs(now)         → ms             // 다음 UTC 자정까지 (0 < r ≤ 86400000)
SZFO.play.hoursLeft(now)       → int            // ceil(untilMs / 3.6e6), 1..24
SZFO.play.kitFree(bs, day)     → boolean        // (bs.kit|0) < 6 && (bs.pk_d|0) !== day
SZFO.play.kitTake(bs, day)     → bs'            // kit+1 (≤6), pk_d = day  (새 객체)
SZFO.play.mul(seed32)          → () => number   // = 기존 mulberry. 놀이는 Math.random·Date 를 쓰지 않는다
SZFO.play.fnv(str)             → uint32         // = 기존 fnv1a32
```
- `kitFree` 가 거짓이면 각 놀이는 키트 대신 합금(지층 20 · 포드 15 · 탐사차 12)을 준다.

---

## 5. 파일 소유와 구축 순서

### 5.1 새 파일 번호 (build.py: 전쟁 페이지는 허용 목록 `00 05 10 20 21 30 40 50 60 61` 만 싣는다 → 아래 전부 허브 전용, 코드 변경 불필요)

| 파일 | 내용 | 정렬 위치 |
|---|---|---|
| `38-opdaily-logic.js` | 지층 `DAILY` 표 · `SZFO.daily` · `SZF.outpostOps.daily` | 37 뒤 · 40 앞 |
| `38-oppod-logic.js` | 포드 `POD` 표 · `SZFO.pod` · `SZF.outpostOps.pod` | 같음 (`d`<`p`<`r` 순) |
| `38-oprover-logic.js` | 탐사차 `RV` 표 · `SZFO.rover` · `SZF.outpostOps.rover` | 같음 |
| `53-opdaily.js/.css` | 지층 화면 `SZF.opDaily` | 52-siege 뒤 · 90-boot 앞, 48·46·47 뒤 |
| `54-oppod.js/.css` | 포드 화면 `SZF.opPod` | 같음 |
| `55-oprover.js/.css` | 탐사차 화면 `SZF.opRover` | 같음 |
| `56-opboard.js/.css` | 작전판 시트 `SZF.opBoard` | 같음 |

- 번호 `52` 는 이미 `52-siege` 가 쓴다. 감독 지시의 "53+" 를 따랐다.
- logic 파일은 `SZFO`(36)·`SZF.outpostOps`(37)가 이미 있어야 하므로 37 뒤(`38-`)에 둔다. 화면 파일은 `SZF.opHand`(48)·`SZF.opArt`(46)가 있어야 하므로 53 이상.
- 모든 logic 파일은 36 처럼 `module.exports` 를 달고 DOM·`Date`·`Math.random` 을 쓰지 않는다. 시험은 22→36→37→38 순으로 읽는다.
- 작전판(56)은 놀이 화면을 `SZF.opDaily` 등으로 **늦게 찾는다**(로드 순서 의존 없음).

### 5.2 소유표 (한 파일은 한 사람만 쓴다)

네 명의 빌더: **F**(기초·작전판), **D**(지층·아틀라스), **P**(포드), **R**(탐사차).

| 파일 | 소유자 | 일 |
|---|---|---|
| `scripts/frontier/src/36-outpostrules.js` | **F** | `sanitize`·`emptyBs` 20개 키, `SZFO.play`(4.5절). **이 파일에 놀이 규칙을 넣지 않는다** |
| `scripts/frontier/src/37-outpostops.js` | **F** | `put()` 에 `d.prp`·`d.kit` 분기, `SZF.outpostOps._play = {tx, put, emitDone}` 노출, `SZF.outpostOps.board(now)` 모음 함수(배지·카드 3개) |
| `scripts/frontier/src/22-outpostdata.js` | (아무도 안 씀) | 표는 각 logic 파일로 옮겼다 |
| `scripts/frontier/src/45-outpost.js` · `45-outpost.css` | **F** | 작업 바에 `E.aBd`, ≤359px 압축 CSS, 작전판 열기, 배지 연결, 장식 신호 |
| `scripts/frontier/src/56-opboard.js` · `.css` | **F** | 작전판 시트 |
| `scripts/frontier/core.test.mjs` | **F** | `emptyBs` 기대값 한 줄 |
| `scripts/frontier/outpost-play.test.mjs`(새) | **F** | 20개 키 sanitize·옛 저장 호환·`SZFO.play`·`put` 확장·전쟁 페이지 보존·작전판 배지 규칙 |
| `scripts/frontier/outpost-board.steps.mjs`(새) | **F** | 12번 묶음(작전판·첫 3분) |
| `38-opdaily-logic.js` | **D** | 지층 규칙·거래 |
| `53-opdaily.js/.css` | **D** | 지층 화면 + 자기 번역 키 `op.dy.*` |
| `scripts/frontier/outpost-daily.test.mjs`(새) | **D** | 12절 시험 24개 |
| `scripts/frontier/outpost-daily.steps.mjs`(새) | **D** | 9번 묶음 |
| `scripts/blender/frontier_outpost.py` | **D** | 새 칸 14개 장난감 |
| `scripts/frontier/outpost_atlas.py` | **D** | 격자 8×5·새 칸 굽기·울타리 재작성 |
| `public/assets/frontier/outpost/atlas*.webp` | **D** | 결과물 |
| `scripts/frontier/src/46-outpostart.js` | **D** | **울타리 안은 스크립트가 씀**. 울타리 밖은 건드리지 않는다(새 아이콘 없음) |
| `38-oppod-logic.js` | **P** | 포드 물리·거래 |
| `54-oppod.js/.css` | **P** | 포드 화면 + 번역 `op.pd.*` + 소리 12개 등록 |
| `scripts/frontier/outpost-pod.test.mjs` · `outpost-pod-sim.mjs` · `outpost-pod.steps.mjs`(모두 새) | **P** | 시험·시뮬·10번 묶음 |
| `38-oprover-logic.js` | **R** | 탐사차 규칙·거래 |
| `55-oprover.js/.css` | **R** | 탐사차 화면 + 번역 `op.rv.*` |
| `scripts/frontier/outpost-rover.test.mjs` · `outpost-rover.steps.mjs`(새) | **R** | 시험·11번 묶음 |
| `scripts/frontier/outpost.steps.mjs` | **아무도** | 기존 1~8 은 그대로. 새 대본은 위처럼 **별도 파일**로 둔다(공유 파일 충돌 방지). `shot.mjs <steps파일>` 로 따로 돈다 |
| `docs/spacez_frontier/OUTPOST_PLAY.md` | 감독 | 이 문서 |

- **번역 키**: 각 화면 파일이 자기 `SZF.i18n.add({ko:{…}, en:{…}})` 로 `op.dy.*` `op.pd.*` `op.rv.*`, 작전판이 `op.bd.*` 를 더한다. 데이터 이름(표 안 글)은 없다. ja·zh·es·pt 는 나중에 `23-outpostlang.js` 에(이번 범위 밖).
- **기초 담당 F 가 쓰는 파일은 36·37·45·56 + 테스트**, 아틀라스는 D. P·R 은 자기 파일 외에는 쓰지 않는다. P·R·D 는 36·37·45·46 을 읽기만 한다.
- 수정이 필요한 합의(다른 사람 파일을 바꿔야 한다)는 새 파일에 임시로 두고 감독에게 물어본다.
- **`bash scripts/bump-cache.sh` 와 `python scripts/frontier/build.py` 는 병합 후 한 번만** — 빌더 중 한 명이 아니라 마지막에 감독/운영 세션이 돌린다. 빌더는 `build.py --check` 도 돌리지 않는다(페이지 파일이 겹쳐 쓰인다). 시험은 `src/` 를 직접 읽는다.

### 5.3 구축 순서

```
단계 0  (감독)   이 문서 확정
단계 1  F 먼저 — 36(sanitize·SZFO.play) → 37(put 확장·_play·board) .  ← 약 한 시간. 그동안 D·P·R 은 아래 병렬 작업
        (병렬) D  Blender 칸 14개 · atlas 재굽기 · 지층 logic(생성기·풀이기·시험 1~9, 20~22)
        (병렬) P  포드 logic(물리·step·replay·autopilot·시험·시뮬)
        (병렬) R  탐사차 logic(make·solve·extend·judge·시험 1~6, 8, 10~13)
단계 2  F 가 36·37 을 올리면 D·P·R 이 자기 `outpostOps.<play>` 거래(finish/done/go)와 `card()` 를 완성하고 ops 시험(저장 포함)을 돌린다
        F 는 45 작업 바·56 작전판(카드는 아직 없는 모듈이면 숨김)
단계 3  D·P·R 각자 화면 파일(53/54/55)·번역·CSS . F 는 작전판 완성·배지·장식
단계 4  각자 진짜 입력 검사(별도 steps 파일) . 한 번에 하나만(shot.mjs)
단계 5  F 의 12번 묶음(첫 3분·새 플레이어) — 세 놀이가 모두 합쳐진 뒤
단계 6  감독: build.py → 전 시험 → bump-cache(한 번) → 한 커밋
```
- 병렬 가능: 단계 1 의 네 갈래, 단계 3 의 네 갈래. 단계 2 가 F 에 막힌다(36·37 이 필요) — F 의 기초 작업만 30~60분이라 병목이 짧다. P·R·D 는 단계 1 동안 `SZF.outpostOps._play` 를 **가짜(스텁)** 로 두고 순수 규칙 시험부터 돌린다.
- 동시 에이전트는 4개를 넘지 않는다. 헤드리스 브라우저 검사(`shot.mjs`)는 한 번에 하나만 — 빌더끼리 순번을 정한다.

---

## 6. 시험

### 6.1 node 시험 파일

| 파일 | 소유 | 내용(요약) |
|---|---|---|
| `core.test.mjs`(기존) | F | `emptyBs` 기대값에 새 키 20개 |
| `outpost-play.test.mjs` | F | ① sanitize: 쓰레기(문자열·음수·거대 수·배열·`__proto__`)→기본값, 모르는 키 보존, 범위·`dys≤dyn`·`dyb≥dys`·`dym` uint32. ② **옛 `safeExtra` 규칙**(숫자·불린·64자 문자열만 통과)을 통과해도 20개 키 값이 그대로. ③ 전쟁 페이지(22·36·37 없이)가 20개 키를 바이트 보존. ④ `put()` 의 `prp`·`kit`(상한 6)·창고 상한. ⑤ `SZFO.play`: `dayOf` UTC 경계(23:59:59.999 / 00:00:00.000), 음수·NaN → −1, `clampDay`, `untilMs`, `kitFree/kitTake`(하루 1개·재고 6). ⑥ 작전판 배지 규칙(만진 놀이는 빠지고 날이 바뀌면 되돌아옴) ⑦ `v>1` 저장은 바이트 그대로 |
| `outpost-daily.test.mjs` | D | 지층 12절 시험 24개 (보상 열은 3절 값으로) |
| `outpost-pod.test.mjs` | P | 포드 12절 시험(라이브=재생, 천장, 17곳 착륙 가능, 도우미, `cues`, 키트 3일 1개·하루 키트 문 …) |
| `outpost-rover.test.mjs` | R | 탐사차 12절 시험 13개 |
| 기존 `outpost.test.mjs` | — | 번역 "빠진 키 막기"가 새 키도 본다(ko·en 필수, 나머지 4개는 폴백) |

- 모든 시험은 SZF 목 환경(기존 `outpost.test.mjs` 방식, 22 먼저 읽기)으로 36·37·38 을 읽고 `SZF._setNow` 로 시계를 쥔다.
- 공통 요구: `Math.random`·`Date` 호출 0건(소스 grep), 같은 입력 = 같은 결과(`JSON.stringify` 비교), 저장 거래는 `save.commit` 한 번이고 바뀐 키는 그 놀이 키·`res`·`kit`·`pk_d` 뿐, 코어·개척지 `b` 는 바이트 불변.

### 6.2 진짜 입력 검사(`shot.mjs`) 대본 번호

기존 `outpost.steps.mjs` 는 1~8. 새 파일마다 자기 번호를 쓰고 `ONLY` 는 그 파일 안의 `9.1` 같은 부번호다(`want(n)` 은 문자열 비교라 부번호가 된다). **한 번에 4분을 넘기지 않게** 나눠 돌린다.

| 번호 | 파일(소유) | 내용 |
|---|---|---|
| 9.1~9.14 | `outpost-daily.steps.mjs` (D) | 8절 A 의 13절 대본(튜토리얼·완벽한 판·보상·공유·새로고침·헛삽·도움 사다리·자동·시계 이동·먼 곳/가까운 곳·화면 크기·키보드·영어·빗나감) |
| 10.1~10.8 | `outpost-pod.steps.mjs` (P) | 포드 13절 대본 |
| 11.1~11.13 | `outpost-rover.steps.mjs` (R) | 탐사차 13절 대본 |
| 12.1~12.8 | `outpost-board.steps.mjs` (F) | 작전판·첫 3분 |

### 6.3 "첫 3분" 경로 두 개 (F 의 12번 묶음, 세 놀이가 모두 붙은 뒤)

**12.1~12.5 — 개척지가 있고 튜토리얼을 끝낸 사람** (저장: m01 개척지, `tut` 1~1024 켜짐, 시계 `_setNow` 로 UTC 정오):
1. 개척지 화면을 연다. 작업 바에 작전판 단추가 보이고 배지 숫자가 **3**, 단추 크기 ≥ 44, 단추가 `collect` 를 밀어내지 않는다(360×640, 320×568 모두).
2. 작전판을 연다. 카드 3장이 모두 `ready`, 각각 `NEW` 점, 시트 높이 ≤ 화면 80%, 모든 카드 ≥ 44px 높이.
3. 지층 카드 → 튜토리얼 판을 **진짜 터치로** 끝낸다(손가락 유령이 0.4초 뒤 보이는지, 합금 +8, `dyf=1`). 시트로 돌아오면 배지가 **2**.
4. 포드 카드 → 연습 비행(첫 `pointerdown` 에 집게가 풀림, 가이드 점선이 보임) → 부드러움 이상이면 `pod_tu=1`·배지 **1**. 쿵이면 `한 번 더`(포드 소모 없음)로 같은 포드 다시.
5. 탐사차 카드 → 손가락 유령이 표본 3개를 잇는지, 한 표본만 줍고 ▶ 하면 맥박이 없는지, 정답 길로 ▶ → 결과 → 배지 **0**. 세 놀이 합쳐 이 경로가 **약 2분 30초 안에** 끝난다는 것을 시간으로 잰다(대본이 기록만 하고 판정하지 않는다).
6. 하루 키트가 세 놀이를 합쳐 최대 1개인지(저장 `pk_d`) · 합계가 3절 "최대" 표를 넘지 않는지 확인한다.

**12.6~12.8 — 완전히 새 사람** (빈 저장 → 첫 거점):
1. 개척지 튜토리얼의 앞부분(비트 16 `plant` 가 켜지기 전: 패널·연결관·거주·온실) 동안 **작전판 단추가 DOM 에 보이지 않거나 `hidden`** 이어야 한다. 첫 씨앗을 심는 순간(비트 16) 단추가 **조용히**(맥박 없이, 배지 3) 나타나고, 손가락 유령은 계속 다음 대상(지층 분석 단추)을 가리키며 작전판 단추에 가려지지 않는다. 기존 대본 1번(첫 3분)은 그대로 통과해야 한다(손가락 안내 순서·저장 `tut` 불변).
2. 비트 `bal`(1024)이 켜진 뒤 처음 보는 세션에서 단추가 한 번 맥박한다. `tutSkip` 으로 건너뛰면 즉시 나타나고 한 번 맥박한다.
3. 어두운 곳(m23)을 먼저 연 사람: 손가락 안내가 없어도 작전판은 비트 16(첫 씨앗)이 켜질 때까지 안 보인다. 튜토리얼 중 작전판의 놀이를 해도 `bs.tut` 이 바뀌지 않고, 닫으면 손가락 안내가 하던 자리에서 이어진다.

---

## 7. 계약 (얼린 서명)

모든 시간은 `SZF.now()`(ms), 날은 UTC 날 번호. 모든 거래는 `SZF.outpostOps._play.tx` 안에서 `SZF.save.commit` **한 번**. 실패하면 저장 불변. 성공하면 `SZF.emit('outpost', {id, kind:'daily'|'pod'|'rover'})`.

### 7.1 `SZF.outpostOps._play` (F, 37)

```
_play.tx(id|null, needBase:boolean, fn(c)) → fn 의 반환값 | {ok:false, why}     // 기존 tx 그대로 노출. c = {x, id, env, now, base, bs, opened}
_play.put(c, base|null, bs, d)            // d = {aly,dat,prp,kit}. aly·dat·prp 는 x.res 에 더하고, kit 는 bs.kit 에 (상한 6) 더한다. base 가 null 이면 b 는 건드리지 않는다
_play.done(id, kind)                      // = SZF.emit('outpost',{id,kind})
SZF.outpostOps.board(now?) → { fresh:{daily,pod,rover}:boolean×3, count:0..3, cards:{daily:Card, pod:Card, rover:Card}, hours:int }
```

### 7.2 `Card` (각 ops 의 `card(id, now?)`, 읽기 전용·저장 안 씀)

```
Card = { play:'daily'|'pod'|'rover',
         state:'ready'|'doing'|'done'|'wait',
         fresh:boolean,                    // 1.5절 '오늘 만지지 않음'
         isNew:boolean,                    // 처음 사용 (dyf==0 / pod_tu==0 / rv_f==0)
         n:int|null, m:int|null,           // 포드 left/3 · 탐사차 done슬롯/3. 지층은 null
         stars:0..3|null,                  // 지층 오늘 별(받았으면)/ 탐사차 오늘 최고 별
         hint:['aly','prp','dat','kit','water','food'] 중 0~3개 }
SZF.outpostOps.daily.card(id, now)   SZF.outpostOps.pod.card(id, now)   SZF.outpostOps.rover.card(id, now)
```

### 7.3 `SZFO.*` (순수) — 이름만 얼린다, 인자·결과는 8절 각 설계서에 있다

| 네임스페이스 | 파일 | 함수 |
|---|---|---|
| `SZFO.play` | 36 (F) | `dayOf clampDay untilMs hoursLeft kitFree kitTake mul fnv` (4.5절) |
| `SZFO.daily` | 38-opdaily (D) | `dayOf dowOf numOf seedOf seedPractice seedTutorial tier tierTutorial make state next script dig isDeduced grade reward claimed streak finish share` — `dayOf` 는 `SZFO.play.dayOf` 의 별칭 |
| `SZFO.pod` | 38-oppod (P) | `dayOf world seedOf make step grade cues replay autopilot dayRoll assistOf cargo reward view land emptyFields` |
| `SZFO.rover` | 38-oprover (R) | `dayOf effDay seedOf make dist solve extend home judge autoRoute pay pack unpack` — `effDay(rv_d, ms)` 는 `max(clampDay(rv_d, dn), dn)` |

- 각 logic 파일의 표는 `SZFO.daily.TABLE`·`SZFO.pod.TABLE`·`SZFO.rover.TABLE` 로 읽기 노출한다(시험·균형 시뮬용).
- 키트·합금 대체: 각 놀이의 `reward`/`finish`/`land`/`pay` 는 `SZFO.play.kitFree(bs, day)` 를 부르고 결과 `bs` 를 `kitTake` 로 만든다. `pk_d` 를 놀이 안에서 직접 쓰지 않는다.

### 7.4 `SZF.outpostOps.<play>` (각 logic 파일, 거래)

| 놀이 | 함수 |
|---|---|
| 지층 | `daily.view(now?)`, `daily.finish(res)`, `daily.card(id, now)` |
| 포드 | `pod.view(id, now?)`, `pod.start(id)`, `pod.done(id, {n, log, auto})`, `pod.card(id, now)` |
| 탐사차 | `rover.view(id, now?)`, `rover.go(id, {d, k, route, auto})`, `rover.card(id, now)` |

(반환 모양은 8절의 각 설계서 5절.) 기존 `SZF.outpostOps.badge/anyReady/live` 는 **그대로** 두고 놀이를 반영하지 않는다(1.7절).

### 7.5 화면 모듈 (`SZF.opDaily` / `SZF.opPod` / `SZF.opRover` / `SZF.opBoard`)

```
SZF.opDaily.open(id, opts)   SZF.opPod.open(id, opts)   SZF.opRover.open(id, opts)
   id   = 개척지 id (하늘 그림·팔레트·시계 기준. 지층은 id 에 규칙이 의존하지 않는다)
   opts = { from:'board'|'card'|'dev', onDone(summary) }
   → { close():Promise<void> }          // 이미 열려 있으면 열린 핸들을 그대로 돌려준다
   summary = { play, rewarded:boolean, stars?:0..3, grade?, got:{aly,prp,dat,kit,water,food} }   // 끝난 판마다 호출
SZF.<mod>.isOpen() → boolean            SZF.<mod>._state() → 시험용 읽기 전용 스냅샷(대본이 읽는다)
SZF.opBoard.open(id) → {close()}        SZF.opBoard.isOpen()        SZF.opBoard.refresh()
```
- 화면은 규칙을 다시 구현하지 않는다. 판정·보상·씨앗은 logic 의 순수 함수 호출뿐이다.
- 층을 닫을 때 타이머·rAF·리스너를 모두 푼다(`ui.screen` 의 `onClose`). 숨은 탭에서는 시계가 멈춘다(`visibilitychange`).
- 모든 탭 대상은 `<button>`. 연속 입력(포드 패드 · 탐사차 지도)만 Pointer Events 한 요소 + `touch-action:none` + `setPointerCapture`.

### 7.6 번역 키 이름공간 (충돌 방지)

| 이름공간 | 소유 | 위치 |
|---|---|---|
| `op.bd.*` | F | 56-opboard.js |
| `op.dy.*` | D | 53-opdaily.js |
| `op.pd.*` | P | 54-oppod.js |
| `op.rv.*`(`op.rv.w.*` 포함) | R | 55-oprover.js |

기존 `op.ui.*`·`op.why.*`·`res.*`·`op.mod.*` 는 **재정의하지 않는다.** 모든 키에 ko·en 둘 다 있어야 하고 자리표시자 `{n}` 이 같아야 한다(시험).

`op.bd.*` 최소 키: `title`(작전판 / Missions) · `until`(`{n}시간 뒤` / `In {n}h`) · `new`(NEW) · `tomorrow`(내일 / Tomorrow) · `done`(완료 / Done).

---

## 8. 세 놀이 설계서 (전문, 이 문서의 결정에 맞게 고침)

아래 A·B·C 안의 절 번호(1~14)는 각 설계서 안의 번호다. 위 1~7절과 겹치지 않게 앞에 A/B/C 를 붙여 부른다.

---

## 8.A 플레이 A — 오늘의 지층 (Daily Strata) 설계서

검증 기록:
- 레이아웃 수치와 보상 수치는 `node -e` 로 다시 계산했다.
- 생성기·풀이기의 유일해 측정치(40/40, 생성 시간)는 초안 작성자의 프로토타입 결과다. 이번에 다시 돌리지 않았다.
- 그래서 바뀐 값(요일표 크기·`minTap`·`g2`)은 모두 시험 12절의 **게이트**로 못 박았다. 게이트가 깨지면 `DAILY` 표의 그 숫자를 고친다.
- 오늘(2026-12-12 UTC)은 일수 20799이고 토요일이다. 이 값이 `DAILY.day0`이다.
- 파일: 규칙·거래 `38-opdaily-logic.js`, 화면 `53-opdaily.js/css`. `DAILY` 표는 `38-opdaily-logic.js` 안에 둔다(22 가 아니다).

### A1. 한 줄 소개 + 다른 놀이와 무엇이 다른가

**한 줄.** 오늘의 지층은 단면도에 숨은 결정의 위치를 줄별 개수와 "결정은 서로 닿지 않는다"는 규칙으로 추리하는, 하루 한 판짜리 논리 퍼즐이다. 전 세계가 같은 판을 받고 운 요소가 없다. 판은 풀이기가 논리만으로 끝까지 풀리고 해가 하나뿐임을 증명한 것만 나온다. 결과는 위치를 드러내지 않는 짧은 글로 공유한다.

| | 지층 두드리기 (48) | 오늘의 지층 (신규) |
|---|---|---|
| 종류 | 거리 단서로 한 덩어리를 찾는 확률 탐사 | 개수·접촉 규칙으로 푸는 연역 퍼즐 |
| 숨은 것 | 맥 한 덩어리(6~7칸) | 결정 4~8개(서로 떨어져 있음) |
| 단서 | 두드릴 때마다 점 1~3개 | 처음부터 가로·세로 개수 전부 공개 |
| 운 | 빗나감이 있다 | 없다. 찍기는 "추측"으로 세어 별에서 깎인다 |
| 반복 | 개척지마다 n번째 판 | 전 세계 하루 한 판(UTC) |
| 보상 | 맥 등급 → 물 산출 | 별 1~3 → 합금·자료(하루 1회) |

### A2. 처음 10초

상시 글은 규칙 한 줄(`op.dy.rule`)뿐이다.

**처음 여는 사람은 요일과 무관하게 고정된 튜토리얼 판을 먼저 받는다**(`dyf == 0`).
- 5×5, k=4, lv1, 고정 씨앗이다.
- 머리줄에는 `op.dy.tutorial` 만 뜬다.
- 보상은 합금 8 한 번이고, 오늘 판의 보상 기회는 소모하지 않는다. `dyn` 도 올리지 않는다.
- 끝내면 `dyf = 1` 이 되고 결과 시트의 주 단추가 "오늘의 지층"이 된다.
- 중간에 닫으면 `dyf` 는 그대로라 다음에도 튜토리얼이다.

글 없이 이해되는 장치:
1. **판 구성.** 단면도 격자의 위쪽과 왼쪽에 숫자가 있고 숫자 옆에 작은 결정 아이콘이 있다. 처음부터 코어 샘플 1~4칸(고리 표식이 붙은 이미 열린 칸)이 보인다. 코어 샘플은 시작할 때 400ms 동안 한 번 펄스한다.
2. **손가락 유령.**
   - 튜토리얼은 0.4초 뒤에 나온다. 일반 판은 아무것도 안 누른 지 12초 뒤에 나온다.
   - 유령은 `next()` 가 돌려준 칸을 누르는 동작을 보인다. 단 `rule ∈ {'line','cap'}` 일 때만 나온다. `look` 이면 절대 안 나온다.
   - 첫 결정이 열리면 유령은 사라진다. 이후엔 숨 쉬는 후광만 남는다.
   - 12초 타이머는 `Date.now` 가 아니라 프레임 dt 누적으로 센다. 숨은 탭에서는 멈춘다.
3. **규칙 한 줄(판 아래).** 아이콘(결정 두 개 + 대각선 ✕) + `op.dy.rule`. 첫 결정이 열리면 주변 8칸에 먼지가 일어 "저 칸들은 비었구나"가 몸으로 이해된다.

### A3. 규칙과 상수 표

#### A3.1 판 규칙
- 판은 W×H이고 위가 지표다. 숨은 결정은 k개다.
- **R0.** 결정은 8방향(가로·세로·대각선)으로 서로 닿지 않는다.
- 줄마다 그 줄의 결정 개수가 공개된다. 행 단서 `rc[h]`, 열 단서 `cc[w]`다.
- 코어 샘플 `rev` 는 처음부터 열린 칸이다. 값은 결정 또는 바위다.
- **한 번 탭 = 한 번 파기.** 결정이면 열리고, 바위이면 그 칸이 영구히 바위로 열린다. 바위 정보도 그대로 쓸 수 있다.
- **자동 정리(`state`)가 하는 일은 두 가지뿐이다.**
  - (a) 결정의 8이웃을 바위로 연다.
  - (b) 가로·세로 줄의 열린 결정 수가 단서와 같아지면 그 줄의 남은 모름 칸을 바위로 연다. 처음부터 단서가 0인 줄도 같다.
  - 두 규칙은 고정점까지 반복한다.
  - **"필요 수 = 남은 칸 수라 결정이 확정되는 경우(R2)"는 자동으로 열지 않는다.** 결정은 반드시 플레이어가 누른다. `state` 는 결정을 절대 대신 열지 않는다(시험 20).
- 연쇄 연출은 프레임당 한 줄씩이다.
- 결정 k개를 모두 열면 끝난다. 시간 제한은 없다.
- **탭 분류**(별 판정용, A3.3):
  - `isDeduced(puz, st, x, y)` 가 참인 칸을 누르면 **풀이 탭**이다. 결과가 결정이든 바위든 벌점이 없다. 손가락이 빗나가 이미 바위로 확정된 칸을 눌러도 아무 일이 없다.
  - 거짓인 칸을 누르면 **추측**(`guess` +1)이다. 결과가 바위이면 헛삽(`wrong` +1)도 센다. `wrong` 은 화면 칩에만 쓰고 별에는 쓰지 않는다.

#### A3.2 요일표 (UTC 요일 `dow = (day + 4) % 7`, 0 = 일)

| dow | 요일 | W×H | k | lv | `minTap` | `g2` | 별 2 이상 가산 `bonus` | 난이도 점(`pips`) |
|---|---|---|---|---|---|---|---|---|
| 1 | 월 | 5×6 | 5 | 1 | 4 | 1 | 0 | 1 |
| 2 | 화 | 6×6 | 6 | 1 | 5 | 1 | 0 | 2 |
| 3 | 수 | 5×6 | 5 | 2 | 4 | 2 | 0 | 2 |
| 4 | 목 | 6×6 | 6 | 2 | 5 | 2 | 3 | 3 |
| 5 | 금 | 6×6 | 7 | 2 | 5 | 2 | 3 | 3 |
| 6 | 토 | 6×6 | 7 | 3 | 5 | 3 | 6 | 5 |
| 0 | 일 | 6×7 | 8 | 2 | 6 | 2 | 6 | 4 |

(`bonus` 는 3절 보상 예산에 맞춰 0/4/8 에서 0/3/6 으로 낮췄다.)
- 이 표는 `DAILY.tiers` 한 곳에 둔다. 튜토리얼 tier는 `{w:5,h:5,k:4,lv:1,minRev:1,minTap:3,g2:1,bonus:0}` 다.
- `minTap` 은 플레이어가 눌러야 하는 결정 수의 하한이다.
  - 정의: `taps = k − (rev 안의 결정 수)`.
  - 목적: 월·화 판이 열자마자 거의 풀려 있는 일(R2가 결정을 자동으로 채우던 문제)을 막는다.
- 화면에 요일 이름은 쓰지 않는다. 한국에서는 UTC 자정이 09:00이라 "토요일 판"이 금요일 아침에 열려 혼란스럽다. 머리줄은 `#N` 과 난이도 점(`pips`)만 보인다.

**풀이 단계(lv)**
- **lv1.**
  - R1: 결정의 이웃은 바위다.
  - R2: 줄의 남은 필요 수가 0이면 나머지는 전부 바위다. 남은 필요 수가 남은 모름 칸 수와 같으면 전부 결정이다.
  - 모순(필요 수가 용량보다 크거나 음수)이면 불가능으로 판정한다.
- **lv2 = lv1 + R3.** 한 줄에서 연속한 모름 구간의 길이 L은 결정을 최대 ⌈L/2⌉개 담는다. 필요 수가 구간 용량의 합과 같으면 홀수 길이 구간의 0·2·4…번째 칸이 결정으로 확정된다.
- **lv3 = lv2 + R4(한 칸 가정).** 모름 칸마다 "결정이라고 가정 → `propagate(2)` 모순이면 바위", "바위라고 가정 → 모순이면 결정"을 본다. 확정이 하나 나오면 처음부터 다시 `propagate` 한다.
- **요구.** lv ≥ 2 인 요일의 판은 lv로는 풀리고 lv−1 로는 안 풀리는 판이어야 한다.
- **한 판 길이(정직한 예상).** 아래는 추정이고 사람 시험 전에는 확정할 수 없다. 이번 범위 안에서 숫자를 더 줄이려면 `DAILY` 표의 `k`·`lv`를 낮춘다.

| 요일 | 예상 시간 |
|---|---|
| 월 | 15~30초 |
| 화 | 20~40초 |
| 수 | 25~45초 |
| 목·금 | 30~70초 |
| 일 | 1~2분 |
| 토 | 처음엔 1~4분 |

토요일은 힌트 사다리가 있고 별 1이 보장된다.

#### A3.3 판정·보상 상수 (`DAILY` 표, `38-opdaily-logic.js`)

| 항목 | 값 |
|---|---|
| 별 3 | `guess == 0` 그리고 `hintCell == 0` (줄 힌트는 영향 없음) |
| 별 2 | `guess + hintCell ≤ g2` (요일표 열) |
| 별 1 | 끝냈으면 최소 1. 자동 풀이는 항상 1 |
| 합금 | 자동 **6** 고정 / 별 1 = **8** / 별 2 = **12** + bonus / 별 3 = **16** + bonus |
| 자료 | 별 3일 때만 1 |
| 키트 | 누적 일수 `dyn` 이 7의 배수가 되는 날 +1. 하루 키트 문(`SZFO.play.kitFree`)이 막히거나 재고가 6이면 합금 +**20**으로 대체 |
| 튜토리얼 | 합금 8, 평생 1회. 하루 보상 기회를 쓰지 않음 |

- `bonus` 는 **별 2 이상에서만** 준다. 자동과 별 1은 요일과 무관하다. 어려운 날 자동 풀이로 보너스를 낚는 길을 막기 위해서다.
- 별 3 개수의 최댓값은 합금 22 + 자료 1이고, 자동은 합금 6(별 3 최댓값의 27%)이다.

### A4. 씨앗과 결정성

**원칙.**
- `Math.random`·`Date.now` 금지. 난수는 36번의 `mulberry(seed)`(`SZFO.play.mul`)하나만 쓴다.
- 섞기는 Fisher–Yates이고 `sort(() => r() − .5)` 는 금지다.
- 정수와 기본 사칙만 쓴다. `r()` 호출 순서를 고정하고 동률은 먼저 나온 것을 쓴다. 풀이기는 난수를 쓰지 않는다.

#### A4.1 시간·씨앗·표
```
SZFO.daily.dayOf(ms)              → SZFO.play.dayOf(ms)     // UTC 일수 = '오늘'
SZFO.daily.dowOf(day)             → (day + 4) % 7
SZFO.daily.numOf(day)             → max(1, day − DAILY.day0 + 1)   // 표시 번호 #N
SZFO.daily.seedOf(day)            → fnv1a32('daily|' + day + '|v1')
SZFO.daily.seedPractice(day, k)   → fnv1a32('daily|' + day + '|pr|' + k)
SZFO.daily.seedTutorial()         → fnv1a32('daily|tutorial|v1')
SZFO.daily.tier(dow)              → {w,h,k,lv,minRev,minTap,g2,bonus,pips}    // A3.2절 표
SZFO.daily.tierTutorial()         → 위 튜토리얼 tier
```

#### A4.2 퍼즐 생성
```
SZFO.daily.make(seed, tier) → {
  w, h, k, lv, gems:[[x,y]…](y,x 오름차순), rc:int[h], cc:int[w],
  rev:[[x,y,v]…]  (v 1=결정 2=바위),
  att:int, relax:0|1|2,   // minTap 을 몇 단계 낮췄나
  down:0|1                 // lv 를 한 단계 낮췄나
}
```
`r = mulberry(seed)`. 한 번의 시도 절차:
1. 칸 w×h 를 Fisher–Yates 로 섞고 앞에서부터 k개를 고른다. 이미 고른 결정과 8방향으로 닿는 칸은 건너뛴다. k개를 못 채우면 다음 시도로 간다.
2. `rc`, `cc` 를 센다.
3. **코어 샘플.** 풀이기(lv)가 판을 완결할 때까지 반복한다.
   - 모름 칸에서 `r()` 로 후보 8개를 뽑는다.
   - 후보마다 "그 칸을 열었을 때 풀이기가 채우는 칸 수"를 잰다.
   - 가장 큰 후보를 `rev` 에 더한다.
4. **가지치기.** `rev` 를 앞에서부터 하나씩 빼 본다. 빼도 풀이기가 완결하면 영구히 뺀다. 단 `minRev`(1) 아래로는 내려가지 않는다.
5. `taps = k − (rev 안의 결정 수)` 가 `minTap − relax` 이상이어야 한다. 아니면 이 시도를 버린다.
6. lv ≥ 2 면 lv−1 풀이기로는 완결하지 못해야 한다. 완결하면 이 시도를 버린다.

400번 안에 못 구하면 `relax` 를 1, 다시 2로 올려 각각 400번씩 더 해 본다. 그래도 안 되면 lv 를 1 낮춰 한 번 더 시도한다(`down = 1`). 시험 2·6이 `relax == 0 && down == 0` 을 요구한다. 깨지면 `DAILY` 표의 `minTap`·`k`·`lv` 를 낮춘다.

**시간·캐시.** 생성은 화면을 열 때 한 번이다. `(day, practiceK)` 키로 메모리에 캐시한다. 생성이 끝나기 전에는 판 껍데기와 `op.dy.loading` 만 보인다. 첫 프레임을 막지 않는다. 초안 측정은 데스크톱 평균 1~29ms, 최악 96ms이고, 이 설계는 `minTap` 때문에 재시도가 늘 수 있어 시험 6이 새로 잰다.

#### A4.3 풀이·힌트·자동·추측 판정
```
SZFO.daily.state(puz, dug)     → {g:int[h][w]}  // 0 모름 1 결정 2 바위
     // rev + dug(플레이어가 판 칸의 진실값) 반영 후 A3.1절의 (a)(b)만 고정점까지 적용. 결정은 절대 안 채운다
SZFO.daily.next(puz, st)       → {x,y,v,rule,lines:[['r',y]|['c',x]…]} | null
     // 풀이기(lv)가 지금 확정할 수 있는 다음 한 칸. rule ∈ 'line'|'cap'|'look'. 끝났으면 null
     // 'look' 은 lv3 판에서만. 이때 x,y 는 가정한 칸, lines 는 빈 배열
SZFO.daily.script(puz)         → [{x,y,v,rule,lines}…]   // rev 상태에서 끝까지 가는 순서(자동 풀이용)
SZFO.daily.dig(puz, x, y)      → 1 | 2                    // 진실값
SZFO.daily.isDeduced(puz, st, x, y) → boolean
     // (x,y) 가 모름 칸이고, 진실의 반대를 가정해 propagate(min(lv,2)) 했을 때 모순이 나면 true
     // lv3 도 propagate 는 lv2 까지만 쓴다. 가정 한 번이 곧 'look' 이기 때문
```
- `next` 는 항상 존재한다. 플레이어가 판 칸은 진실이라 풀이기보다 정보가 많을 뿐이고, lv로 풀리는 판은 어떤 진실 일관 중간 상태에서도 lv로 풀린다.
- `isDeduced` 는 한 번에 수 ms다. 탭마다 한 번 부른다.
- **구현 요약.**
  - `propagate(level)` 은 다음을 반복한다: 결정 → 이웃 바위, 줄 필요 0 → 전부 바위, 필요 = 남은 칸 → 전부 결정, 필요 > 용량 → 모순, level ≥ 2 에서 R3.
  - `solve(3)` 은 `propagate(2)` 가 더 확정하지 못할 때 R4를 한 칸씩 본다.

#### A4.4 판정·보상·공유 (순수)
```
SZFO.daily.grade({guess, hintCell, auto, g2}) → 1..3
SZFO.daily.reward(stars, auto, bonus, nAfter, kitFree:boolean, kitNow) → {aly, dat, kit, aly2}
     // auto → aly 6 / 별1 → 8 / 별2 → 12+bonus / 별3 → 16+bonus, dat 1(별3만)
     // nAfter % 7 == 0: kitFree 이면 kit 1, 아니면 aly2 20
SZFO.daily.claimed(dy, day)    → boolean     // A5.3절의 마스크 규칙
SZFO.daily.streak(dy, today)   → {run, best, total, week:[7 booleans 오래된 것→오늘], showRun}
SZFO.daily.finish(cx, r)       → {ok, bs, d:{aly,dat,kit}, kit, stars, rewarded, why?, n, run, best}
SZFO.daily.share(info)         → string    // 아래
```
**`finish` 입력** `r = {mode:'daily'|'tutorial', day, guess, wrong, hintCell, hintLine, auto, found:'x,y;…', log}`. 별은 서버 대신 `grade` 가 `guess`·`hintCell`·`auto` 로 계산하며 클라이언트가 보낸 별은 읽지 않는다. 숫자는 0..99로 sanitize한다.

**`finish` 판정 순서**(`today = dayOf(cx.now)`):

| 단계 | 조건 | 결과 |
|---|---|---|
| 1 | `mode == 'tutorial'` | `found` 일치 확인 → `dyf == 1` 이면 `{ok:true, rewarded:false}`, 아니면 합금 8 지급 + `dyf = 1` (`dyn`·`dyd` 는 건드리지 않는다) |
| 2 | `r.day ∉ {today, today−1}` | `{ok:true, rewarded:false, why:'old'}` (연습) |
| 3 | `found` ≠ 퍼즐 gems | `{ok:false, why:'none'}`, 저장 불변 |
| 4 | `dyd − today ≥ 31` | 시계가 크게 앞섰던 기록이다. `dyd = 0`, `dym = 0`, `dys = 0` 으로 되돌리고(`dyn`·`dyb` 는 유지) 5단계로 간다 |
| 5 | `claimed(dy, r.day)` | `{ok:true, rewarded:false, why:'claimed'}` |
| 6 | 그 외 | 보상 적용 |

- **자정 유예.** 화면을 연 뒤 자정을 넘겨 끝내도 `r.day == today−1` 이고 그날이 아직 `claimed` 가 아니면 어제 판의 보상을 받는다. 오늘 판은 따로 받을 수 있다. 하루에 받을 수 있는 최대 횟수는 마스크가 막아 어제분 + 오늘분 = 2회다.
- **자동 풀이도 보상 기회를 쓴다.** 5·6단계와 같다.

**공유 문자열 형식**(3줄, 120자 이하):
```
{op.dy.title 현재 언어} #{n} {★★☆}
{log 한 줄}                  (자동 풀이면 'AUTO')
luckyplz.com/games/frontier/
```
- `log` 는 탭 순서대로 한 글자씩이다. `◆` = 풀이 탭으로 연 결정, `◇` = 추측이 맞은 결정, `·` = 추측이 바위, `?` = 칸 힌트 사용(끝에 모아서 한 글자씩).
- 풀이 탭이 바위였던 경우는 적지 않는다(벌점 없음).
- 24글자를 넘으면 앞 23글자 + `…`.
- 허용 문자는 `◆◇·?…★☆` + 숫자·글자·URL이다.
- **위치·줄 개수는 담지 않는다.** 시험 17이 같은 `rc` 를 가진 서로 다른 판이 같은 공유문을 내는지 확인한다.

### A5. 저장

#### A5.1 평평한 숫자 키 7개 (`bs` 직속) — 판 올리기 없음
**객체 `bs.dy` 는 쓰지 않는다.** 옛 페이지의 `sanitize` 는 `safeExtra`(`36-outpostrules.js:749`)로 모르는 키를 거르는데, 이 함수는 숫자·불린·64자 이하 문자열만 통과시키고 객체는 지운다. 객체였다면 옛 탭이 한 번 저장하는 순간 `dy` 가 사라져 같은 날 보상을 다시 받고 연속·누적도 초기화된다. 숫자 키는 옛 코드도 보존한다.

`bs.v` 는 1 그대로이고, 없는 키는 기본값으로 채운다. 키 7개의 범위·sanitize·기본값은 위 2.2절 표가 원천이다(`dyd dyn dys dyb dym dyq dyf`). 하루 키트 문은 공용 키 `pk_d`(2.2절)다. sanitize 는 F 가 36 에서 한다 — D 는 36 을 고치지 않는다.

- **하루 안의 진행(판 칸·헛삽)은 저장하지 않는다.** 새로고침하면 같은 씨앗·같은 코어 샘플로 다시 열린다. 씨앗이 날짜뿐이라 다시 굴리기는 불가능하다. 새로고침으로 헛삽 0 판을 다시 해 별을 세탁하는 길은 열려 있다. 차이는 최대 합금 +4(별 1→3 의 8→16)와 자료 1이고 받아들이는 위험이다(A14).

#### A5.2 `SZF.outpostOps.daily` (`38-opdaily-logic.js`)
모든 읽기·쓰기는 `SZF.outpostOps._play.tx(null, false, fn)` 를 쓴다. 개척지 `id` 와 무관하다.
```
daily.view(now?)   → {day, num, tier, seed, tutorial:(dyf==0), claimed, canReward:!claimed,
                      streak:{run,best,total,week,showRun}, practiceOnly:false}
daily.finish(res)  → {ok, rewarded, stars, aly, dat, kit, n, run, best, why?}
        // 한 번의 SZF.save.commit. res.aly/dat, bs.kit, pk_d, dyd/dyn/dys/dyb/dym/dyq/dyf 만 바꾼다.
        // 성공하면 emit('outpost', {id:null, kind:'daily'})
daily.card(id, now?) → Card   // 7.2절. fresh = (dyf==0) || !claimed(today). isNew = dyf==0. hint = ['aly','dat']
```
(초안의 `daily.ready()` 는 폐지했다 — 1.7절. `anyReady()` 에 넣지 않는다.)

#### A5.3 마스크 규칙·새로고침·시계·다른 탭
`claimed(dy, day)`: `dyd == 0` 이면 false. `g = dyd − day` 가 0 미만이면 false(그날이 더 최근). `g > 31` 이면 false. 그 외에는 `(dym >>> g) & 1`.

보상을 받으면:
- `day > dyd` 이면 `gap = day − dyd` 로 `dym = gap ≥ 32 ? 1 : ((dym << gap) | 1) >>> 0`, `dyd = day` 로 올린다. `dyd == 0` 이거나 `gap ≠ 1` 이면 `dys = 1`, `gap == 1` 이면 `dys += 1`.
- `day < dyd`(시계가 거꾸로 돌았다가 그 날을 받는 경우)이면 `dym |= (1 << g) >>> 0` 만 한다. 연속은 건드리지 않는다.
- 공통으로 `dyn += 1`, `dyb = max(dyb, dys)`, `dyq = stars` 다. **`dyn` 은 일일 판의 보상 지급에서만 오르고 튜토리얼은 올리지 않는다.**

**상황별 동작**
- **새로고침.** 같은 판이다. 이중 지급은 마스크가 막는다.
- **시계가 거꾸로 감.**
  - `day < dyd` 여도 그 날 비트가 0이면 보상을 받는다. 시계를 한 번 잘못 앞으로 맞췄다고 일일이 잠기지 않는다.
  - 비트가 1이면 `rewarded:false` 이고 `dy*` 는 한 바이트도 안 바뀐다. 화면은 `op.dy.got` 만 보인다.
  - `dyd` 가 오늘보다 31일 이상 앞서 있으면 `finish` 4단계가 기록을 되돌려 놓는다.
  - 시계를 앞으로 돌려 하루씩 받는 길은 기존 `claim` 시계와 같은 수준의 열린 구멍이다. 서버 없이는 못 막고, 그대로 둔다(A14).
- **다른 탭.** `tx` 가 `SZF.save.sync()` 를 먼저 부르므로 다른 탭이 이미 받았으면 `claimed` 라서 `{ok:true, rewarded:false}` 로 끝난다. 두 탭이 동시에 끝내도 `commit` 이 직렬이라 한 쪽만 받는다.
- **자정 넘김.** A4.4절의 유예가 처리한다. 판을 연 채 날이 바뀌면 끝낸 뒤 `op.dy.midnight` 토스트와 "새 판" 단추가 나온다.

#### A5.4 연속 일수 표시 (벌 없음)
- `showRun = (dyd ≥ today − 1)`. 참일 때만 `op.dy.run` 으로 `dys` 를 보인다. 거짓이면 `op.dy.week`(누적 `dyn` 일)만 보인다. **숫자가 0 으로 떨어지는 장면은 없다.**
- `week` 는 `dym` 의 bit 0..6 으로 최근 7일 점(◆/·)을 그린다.
- 위의 복원 기능 때문에 `dyd` 가 오늘보다 앞서 있어도 `week` 는 `dyd` 기준으로 그린다.

### A6. 보상과 하루 상한

| 경우 | 합금 | 자료 | 비고 |
|---|---|---|---|
| 튜토리얼 | 8 | 0 | 평생 1회 |
| 자동 풀이 | 6 | 0 | 하루 보상 기회 소모 |
| 별 1 | 8 | 0 | |
| 별 2 | 12 + bonus | 0 | bonus = 0/3/6 |
| 별 3 | 16 + bonus | 1 | |

- **하루 최대** 합금 22와 자료 1이다(토·일 별 3). 연습은 0이다.
- **7번째 날.** `dyn % 7 == 0` 이 되는 날 키트 +1(`bs.kit` 상한 6, 하루 키트 문 `pk_d`). 키트를 못 주면 합금 +20으로 바꾼다.
- **주간 최대(별 3만 받을 때).** 월~수 16×3 = 48, 목·금 19×2 = 38, 토·일 22×2 = 44 로 합금 130과 자료 7이다. 키트 1(≈합금 45)을 더해 합금 환산 약 175이다.
- **기존 경제와 비교.** 3절의 표가 원천이다. 하루 최대 22는 Lv1 하루 산출 115 의 19%, Lv3 의 6%, Lv5 의 4%다.
- **파밍 방지.** 하루 한 번(마스크), 연습은 0, 튜토리얼은 평생 한 번이다. 클라이언트 보고(`guess`·`hintCell`)는 서버가 없어 못 믿는다. 서버 없이 검증하는 것은 `found` 와 퍼즐 gems 의 일치뿐이다. 열려 있는 구멍은 별 세탁(새로고침)과 시계 앞으로 돌리기로, 둘 다 A14에 적는다.

### A7. 화면

새 파일 `53-opdaily.js/css`. 전역 `SZF.opDaily`, 공용 손 `SZF.opHand`(48)를 쓴다. 소리 표·`FALL` 표는 48번에 있으므로 53번은 48번 뒤에 로드된다.
```
SZF.opDaily.open(id, {from, onDone}) → {close():Promise}   // 이미 열려 있으면 그것을 돌려준다. ui.screen({cls:'szf-hs-layer'}) 와 H.shell 사용
```
**입구는 작전판 카드 하나뿐이다**(1절). 열 때 `view()` 로 튜토리얼/오늘/이미 받음(연습)을 정한다.

**칸 크기 공식(칸 사이 2px 포함).**
`c = clamp(min(⌊(w − 2m − cl − (W−1)·2) / W⌋, ⌊(h − 52 − 28 − 128 − (H−1)·2) / H⌋), 44, 58)`
- `m` = 좌우 여백이고 w ≥ 360 이면 12, 그보다 좁으면 8이다.
- `cl` = 행 단서 열의 폭이고 w ≥ 360 이면 28, 그보다 좁으면 24다.
- 128 = 규칙 줄 24 + 바닥 104.

#### A7.1 360×640 (세로 폰, 기준) — 6×7
| 구간 | 높이 | 내용 |
|---|---|---|
| 머리줄 | 52px | 왼쪽 최근 7일 점 · 가운데 `#N` + 난이도 점 · 오른쪽 닫기 ✕ 44×44 |
| 열 단서 줄 | 28px | 각 열 위에 결정 아이콘 10px + 숫자 16px bold |
| 판 | 355px | 칸 `c = 49`(가로 한계 ⌊(360−24−28−10)/6⌋ = 49, 세로 한계 60). 판 폭 `6×49+10+28+24 = 356 ≤ 360`, 판 높이 `7×49+12 = 355` |
| 규칙 줄 | 24px | 아이콘 + `op.dy.rule` |
| 바닥 | 104px | 힌트 56×56 · 가운데 "남은 결정" 카운터 · 자동 56×56. 아래 24px 여백 포함 |

합계 `52+28+355+24+104 = 563 ≤ 640`(77px 여유). 5×6(월·수) 판은 가로 한계가 더 커서 칸이 58px까지 커진다.

#### A7.2 320×568
- `m = 8`, `cl = 24`, 칸 `c = 45`(가로 ⌊(320−16−24−10)/6⌋ = 45, 세로 한계 49).
- 판 폭 `6×45+10+24+16 = 320 ≤ 320`, 판 높이 `7×45+12 = 327`.
- 세로 합계 `52+28+327+24+104 = 535 ≤ 568`(33px 여유).
- 머리줄은 점과 ✕만 남기고 `#N` 을 접는다. 규칙 줄은 아이콘만 남긴다.
- 칸은 44 아래로 줄이지 않는다.

#### A7.3 가로 폰 (`H.size().wide`) — 판을 전치해서 그린다
- 6×7(W×H) 판을 7열×6행으로 그린다. 화면 좌표 `(X,Y) = (y,x)` 이고 줄·열 단서만 서로 바뀐다. 퍼즐 데이터·공유 문자열·키보드 이동은 그대로이고, 칸 `click` 핸들러가 화면 좌표를 퍼즐 좌표로 되돌린다(시험 21).
- 칸 `c = clamp(⌊(h − 4 − 24 − (rows−1)·2)/rows⌋, 44, 52)`, 위 단서 줄 24px, 칸 사이 2px.
- 640×300 일 때 `rows = 6`, `c = 44`로 판 높이 `6×44+10 = 274`, 단서 줄까지 합쳐 298이다. 폭은 `7×44+12+24 = 344`다.
- 오른쪽 컬럼은 폭 `640 − 12 − 344 − 12 = 272`px이고 `#N`·난이도 점·닫기·규칙 줄·힌트·자동·카운터가 쌓인다.
- **지원 최소 높이는 300이다.** 그보다 낮으면(예 568×280) 예외로 칸을 40까지 줄인다.

#### A7.4 PC (마우스 + 키보드)
- 칸 최대 64px. 판은 가운데이고 바닥 단추는 판 아래 한 줄이다.
- 키: 방향키는 칸 포커스 이동(roving tabindex), Space·Enter는 파기, **H** 힌트, **A** 자동 풀이(첫 누름은 확인 토스트, 두 번째 누름이 실행), **Esc** 닫기, **S** 결과 시트에서 공유.
- 모든 탭 대상은 진짜 `<button>`이다(칸 W×H개 + 힌트·자동·닫기·공유·연습·오늘). 연속 드래그가 없어서 Pointer Events 단일 요소 규칙은 이 놀이에 해당 없고, 칸은 `ui.press` 로 건다. 판 파기는 `click`(눌렀다 같은 칸에서 뗌) 기준이라 손가락이 미끄러져 다른 칸에서 떼면 취소된다.

#### A7.5 닫기·다시 하기 자리
- 닫기는 머리줄 오른쪽 ✕(44×44)와 Esc다.
- 끝나면 결과 시트가 판 위에 덮인다. 단추는 **공유**(주 단추 56px), **연습**, **닫기** 세 개다. 튜토리얼 결과 시트의 주 단추는 "오늘의 지층"이다.
- 이미 오늘 보상을 받았으면 열 때 바로 연습판(`seedPractice(day, k)`)이 열린다. 머리줄에 `op.dy.done` 칩이 뜨고 `op.dy.practiceTag` 가 판 위에 작게 붙는다. 같은 판이 아니라 다른 판이라 순서 암기로 이어지지 않는다. `k` 는 메모리 카운터라 새로고침하면 0으로 돌아간다. 연습판의 크기는 오늘 요일 tier 와 같다.
- 끝날 때마다 `opts.onDone(summary)`(7.5절)를 부른다. 작전판이 카드를 갱신한다.

### A8. 손맛

화면 전체 흔들림은 쓰지 않는다. 요소 하나의 scale, 입자, 짧은 정지, 소리로만 말한다. `ui.calm` 이면 scale·입자를 줄인다. 숨은 탭에서는 입자와 타이머가 멈추고, 별 판정은 타이머가 아니라 탭 수로 하므로 영향이 없다.

| 순간 | 피드백 |
|---|---|
| 칸 누르는 동안 | 칸이 `scale .94`, 놓으면 복귀(80ms) |
| **결정 열림** | 결정 스프라이트가 `scaleX 1.18 / scaleY .82` 로 먼저 찌그러졌다가 `0 → 1.3 → .92 → 1` 로 튀어나온다. `crys` 8개 + `glint` 3개. 소리 `opHPick{n}`(n = 이 판에서 지금까지 연 결정 수, 올라가는 음계, 최대 8). 진동 `hap(10)` |
| 이웃 자동 바위 | 8칸이 30ms 간격으로 `dust` 와 함께 `scaleY .85 → 1`. 소리 `opHWipe2` 번갈아 |
| 추측이 바위(헛삽) | 칸이 `scaleY .8 → 1.05 → 1` 로 납작해지고 `dust` 6개. 소리 `opHThud`. 헛삽 칩이 튀며 +1 |
| 풀이 탭이 바위 | `dust` 2개와 `opHWipe2` 만. 칩은 안 올라간다 |
| 줄이 개수를 채움 | 그 줄의 단서가 금빛으로 변하고 ✓ 가 `scale 1.4 → 1`. 줄을 따라 빛 띠가 한 번 훑는다(220ms). 남은 칸이 바위로 연쇄. 소리 `opHSnap` |
| **짧은 정지(마지막 결정)** | 모든 입자와 애니메이션을 120ms 멈춘 뒤 결정들이 위에서 아래로 60ms 간격으로 빛난다. 소리 `opHDing` |
| 별 공개 | 별 1·2·3 을 400ms 간격으로 튕겨 올린다. 각 별마다 `opHPick1..3`. 3★ 이면 결정들이 `coin` 처럼 흩어졌다 단서 위치로 모인다 |
| 보상 칩 | 합금·자료 아이콘 + 양이 판 가운데에서 위로 떠올라 자원 칩으로 날아간다. 소리 `opHPop` |
| 코어 샘플 | 시작할 때 고리 표식이 `ring` 입자와 함께 한 번 펄스 |
| 줄 힌트 | 근거 줄의 단서가 1.2초 맥박하고 `glint`. 소리 `opHSweep` |
| 칸 힌트 | 그 칸에 금빛 점선 고리가 맥박. 소리 `opHSnap`. `look` 일 때는 말풍선 모양 점선 고리 + `op.dy.look` |
| 자동 풀이 | 단계마다 근거 줄이 0.45초 빛난 뒤 칸이 열린다. `look` 단계는 가정한 칸에 말풍선 아이콘이 0.45초 뜬다. 전체 5초 안 |

새 소리 이름은 만들지 않는다. 기존 `opHPick1..8 · opHThud · opHWipe2 · opHSnap · opHSweep · opHDing · opHPop` 을 쓴다(48번 표에 모두 있음을 확인했다). 그래서 `SND`·`FALL` 표는 건드리지 않는다.

### A9. 자동 모드 / 실패 도움 사다리

**아무것도 잃지 않는다.** 별이 줄 뿐이다. 모든 단계는 판을 끝낼 수 있게 한다.

| 단계 | 언제 | 무엇 |
|---|---|---|
| 0 | 아무것도 안 누른 지 12초(튜토리얼은 0.4초) | 손가락 유령. `look` 이면 안 나온다 |
| 1 | 추측이 바위로 나옴 | 헛삽 칩이 뜬다. 다른 일 없음 |
| 2 | 헛삽 2번 | 힌트 단추가 맥박한다 |
| 3 | 힌트 첫 누름 | `next` 가 `line`/`cap` 이면 **줄 힌트**: 근거 줄의 단서가 맥박한다. 별에 영향 없음. `look` 이면 곧바로 4단계(칸 힌트)가 된다 |
| 4 | 힌트 두 번째 누름(같은 상황에서) | **칸 힌트**: 그 칸에 금빛 점선 고리. `hintCell` +1. 별 3이 막힌다 |
| 5 | 자동 단추(언제든) | 자동 풀이. 합금 6. 오늘 보상 기회를 소모한다 |

- 별 2 는 `guess + hintCell ≤ g2` 라 힌트 몇 번은 쓸 수 있다.
- 자동은 확인 한 번이 있다(토스트에 `op.dy.autoAsk` 와 합금 6). 이미 오늘 보상을 받은 뒤의 연습에서는 확인 없이 바로 된다.
- 연습판에도 힌트·자동이 똑같이 있다.
- 힌트가 `look` 칸을 가리킬 때 줄 단서를 빛내지 않는 이유: 한 칸 가정 규칙에는 근거 줄이 없고, 줄을 밝혀도 설명이 안 된다.

### A10. 그림

#### A10.1 새 아틀라스 칸 — 1개
격자는 4.4절의 8×5 로 확정됐다. 이 놀이의 칸은 4번째 줄(인덱스 4) 첫 칸이다.

| 이름 | 칸 위치 | 크기 | 무엇 | 각도 |
|---|---|---|---|---|
| `gem` | (0,4) | 1×1 (64px, @2x 128px) | 위로 솟은 육각 결정 군집. 가운데 큰 기둥 하나 + 양옆 작은 둘, 면이 번쩍이는 청록-자수정 코팅 장난감 재질, 잉크 외곽선, 바닥에 얇은 접지 그림자 | 3/4 위에서 본 면(기존 아틀라스와 같음) |

- `OP_CELLS` 에 `gem:{c:0,r:4,w:1,h:1}` 을 더하는 일은 `outpost_atlas.py` 가 울타리(`OP_V`)를 다시 쓸 때 반영되며, 손으로 고치지 않는다(소유자 D).
- 아틀라스가 로드되기 전이나 실패하면 코드 폴백(결정 모양 SVG `vein` 아이콘 + 청록색)이 선다.

#### A10.2 캔버스·CSS로 그리는 것
- 지층 띠: 판 뒤 4겹 `clip-path` 물결(survey `.hs-st` 와 같은 코드).
- 칸 바탕: 개척지 팔레트(`--hs-g`, `--hs-r`)에서 파생한 미파낸 칸(돌출)과 파낸 바위 칸(움푹, 먼지 점 하나).
- 코어 샘플의 고리 표식(CSS 원 + 안쪽 점).
- 단서 숫자·아이콘, 만족 시 금빛 ✓. 입자는 `mkFx` 의 기존 `crys`·`dust`·`glint`·`coin`·`ring` 만 쓴다.
- 손가락 유령은 `H.finger`(기존).
- **가독성 규칙.** 결정은 채움색이 아니라 외곽선(#1d1b2e 2px)의 대비로 읽힌다. 17곳의 5개 팔레트(밝은 `ice` #cde6f6, 어두운 `dark` #7f869f 포함)에서 결정 외곽선과 칸 색의 명암비가 3:1 이상임을 시험 14가 확인한다.

### A11. 번역 키 표

모든 키는 `op.dy.` 로 시작하고 `53-opdaily.js` 안의 `SZF.i18n.add` 에 ko·en 을 둔다. ja·zh·es·pt 는 나중에 `23-outpostlang.js` 에 더하며 없으면 영어로 폴백한다.

| 키 | ko | en |
|---|---|---|
| `op.dy.title` | 오늘의 지층 | Daily Strata |
| `op.dy.tutorial` | 첫 지층 | First strata |
| `op.dy.rule` | 결정은 서로 닿지 않아요 | Crystals never touch |
| `op.dy.left` | 남은 결정 {n} | Left {n} |
| `op.dy.wrong` | 헛삽 {n} | Misses {n} |
| `op.dy.hint` | 힌트 | Hint |
| `op.dy.look` | 여기에 있다면? | What if here? |
| `op.dy.auto` | 자동 풀이 | Auto solve |
| `op.dy.autoAsk` | 한 번 더 누르면 자동으로 풀어요 (합금 {n}) | Tap again to auto-solve ({n} alloy) |
| `op.dy.done` | 오늘 완료 | Done today |
| `op.dy.got` | 이 날은 이미 받았어요 | Already claimed |
| `op.dy.practice` | 연습 | Practice |
| `op.dy.practiceTag` | 연습 · 보상 없음 | Practice · no reward |
| `op.dy.share` | 공유 | Share |
| `op.dy.copied` | 복사했어요 | Copied |
| `op.dy.shared` | 공유했어요 | Shared |
| `op.dy.week` | 일지 {n}일 | Log {n} days |
| `op.dy.run` | 연속 {n} | Run {n} |
| `op.dy.stars1` | 해냈어요 | Solved |
| `op.dy.stars2` | 좋아요 | Nice |
| `op.dy.stars3` | 완벽해요 | Perfect |
| `op.dy.midnight` | 새 지층이 나왔어요 | New strata are in |
| `op.dy.kit7` | 일곱 번째 날! 키트 +1 | Day seven! Kit +1 |
| `op.dy.loading` | 파는 중… | Digging… |

### A12. node 시험 목록 (`scripts/frontier/outpost-daily.test.mjs`)

| # | 이름 | 막는 것 |
|---|---|---|
| 1 | `determinism-golden` | 같은 날·같은 tier 를 두 번 생성해도 같고, 20799..20812(14일)의 결정 좌표·`rc/cc`·`rev` 가 고정 스냅샷과 같다. 난수 소비 순서가 바뀌면 전 세계 판이 바뀐다 |
| 2 | `two-years-all-solvable` | 20799부터 730일 전부 `make` 성공, `down == 0`, `relax == 0`, 결정 k개 서로 안 닿음, `rc/cc` 일치, `rev ≥ 1`, `taps ≥ minTap` |
| 3 | `unique-bruteforce` | 위 모든 판에서 풀이기와 무관한 백트래킹으로 센 해가 정확히 1개(코어 샘플 + 개수 + 닿지 않음) |
| 4 | `tier-requires-level` | lv ≥ 2 인 요일의 판이 lv−1 풀이기로는 완결되지 않는다 |
| 5 | `practice-seeds` | 요일마다 연습 `k = 0..199` 가 2~4와 같은 성질을 만족한다. 튜토리얼 판도 같다 |
| 6 | `gen-time` | 최악 생성 시간 ≤ 250ms, 평균 ≤ 60ms(node). 2·5의 전수에서 잰다 |
| 7 | `dow-table` | `dowOf(20799) == 6`, 7일 연속의 tier 가 A3.2절 표와 같다. UTC 경계(23:59:59.999 / 00:00:00.000)에서 일수가 바뀐다 |
| 8 | `next-always-valid` | 임의의 진실 일관 중간 상태(0~k+3개를 무작위로 판)에서 `next` 가 돌려준 칸의 값이 진실과 같다. 끝까지 반복하면 칸 수 이내에 끝나고 `null` 은 끝났을 때뿐이다 |
| 9 | `script-consistency` | `script(puz)` 의 마지막 상태가 정답 판과 같고 각 단계가 그 시점 풀이기에서 유효하다 |
| 10 | `grade-reward` | 별 판정과 보상 표 전체: 자동 6, 별 1 8, 별 2 `12+bonus`, 별 3 `16+bonus`와 자료 1, `bonus` 는 별 2 이상에서만(0/3/6), 7번째 날 키트, 키트 문이 막히면 합금 20 |
| 11 | `finish-once-per-day` | 같은 날 `finish` 두 번 → 두 번째는 `rewarded:false`, `bs` 불변. 저장 다시 읽기(새로고침 모사)도 마찬가지 |
| 12 | `clock-rules` | (a) `day < dyd` 이고 그 날 비트가 0이면 보상하고 연속은 그대로, 비트가 1이면 `bs` 불변. (b) 하루 건너뜀은 `dys = 1` 로 새로 시작하고 `dyn`·`dyb` 는 줄지 않는다. (c) `gap ≥ 32` 면 `dym = 1`. (d) `dyd − today ≥ 31` 이면 되돌려 받고 `dyn`·`dyb` 는 유지. (e) 자정 유예: `r.day == today−1` 이고 안 받았으면 보상, 그 이전 날은 연습. 하루(UTC)에 합쳐 2회 넘게 받을 수 없다 |
| 13 | `finish-found-check` | `found` 가 gems 와 다르면 `{ok:false}` 이고 저장 불변 |
| 14 | `palette-contrast` | 결정 외곽선 색과 5개 팔레트의 `g`·`r` 의 명암비가 3:1 이상 |
| 15 | `ops-commit-shape` | `outpostOps.daily.finish` 가 `save.commit` 한 번이고 `res.aly/dat`·`bs.kit`·`pk_d`·`dy*` 7개만 바뀐다. 코어·개척지 `b` 는 바이트 불변 |
| 16 | `sanitize-dy` | 쓰레기(문자열·음수·거대 수·`__proto__`·배열) → 기본값. 모르는 키는 보존. `dys ≤ dyn`, `dyb ≥ dys`, `dym` uint32 (F 의 `outpost-play.test.mjs` 와 같은 케이스를 D 가 자기 쪽 규칙으로 한 번 더 건다) |
| 17 | `share-format` | 골든 문자열, 120자 이하, 허용 문자 집합만, 위치·줄 개수를 담지 않는다(같은 `rc` 의 서로 다른 판이 같은 공유문), `log` 24글자 초과 시 `…` |
| 18 | `i18n-keys` | `op.dy.*` 의 ko·en 이 모두 있고 자리표시자(`{n}`)가 같다 |
| 19 | `old-save-compat` | (a) 옛 `bs`(`dy*` 없음)를 채워 읽으면 `dy*` 기본값이고 나머지는 바이트 불변. (b) `dy*` 7개 값을 36번의 **옛** `safeExtra` 규칙(유한 숫자·불린·64자 이하 문자열만 통과)에 통과시켜도 값이 그대로다. (c) 전쟁 페이지가 `dy*` 를 보존한다 |
| 20 | `state-never-fills-gems` | `state(puz, dug)` 가 결정(값 1)을 `rev`·`dug` 에 없이 채우지 않는다. 필요 수 = 남은 칸 수 상황에서도 마찬가지다 |
| 21 | `is-deduced-and-guess` | `isDeduced` 가 R2 칸·R3 칸·R4 칸에서 true, 모순이 안 나는 칸에서 false. 풀이기를 완전히 따르는 플레이어는 `guess == 0`. 전치 화면의 좌표 변환(`(X,Y) = (y,x)`)이 왕복 가능 |
| 22 | `random-bot-gate` | 모름 칸을 균등 무작위로 누르는 봇을 요일별 100판씩 돌려 별 3 비율 ≤ 3%, 별 ≥ 2 비율 ≤ 35%. 깨지면 `g2` 를 낮춘다 |
| 23 | `tutorial-flow` | `dyf == 0` 이면 `view().tutorial`. 튜토리얼 `finish` 가 합금 8 + `dyf = 1`, 두 번째는 보상 없음, 오늘 판 보상 기회·`dyn` 에 영향 없음. 튜토리얼 `next` 가 `look` 을 돌려주지 않는다 |
| 24 | `layout-fit` | 공식에 4개 크기(360×640, 320×568, 640×300 전치, 1280×800)를 넣고 6×7·5×6 두 판에서 가로·세로 합이 폭·높이 이하이며 `c ≥ 44`(640×300 은 44, 280 높이는 40)인지 계산한다. 실제 DOM 은 13번 스크립트가 `scrollWidth ≤ innerWidth` 로 잰다 |
| 25 | `kit-gate` | 7번째 날에 `pk_d == today`(다른 놀이가 이미 키트를 줌)이면 키트 대신 합금 20, 재고 6 이어도 같다. 아니면 키트 +1 과 `pk_d = today` |
| 26 | `card-shape` | `daily.card()` 가 7.2절 모양이고 `fresh` 가 튜토리얼 전·미수령에서만 참이다. 받은 뒤엔 거짓, 날이 바뀌면 다시 참. `view`·`card` 는 저장을 쓰지 않는다 |

### A13. 진짜 입력 검사 대본 개요

`scripts/frontier/outpost-daily.steps.mjs`(새 파일, 9번 묶음). 실제 터치·마우스·키만 쓴다. 정답 칸 좌표를 알아낼 때만 페이지 평가로 `SZFO.daily.script(...)` 를 읽는다. 한 번에 4분을 넘기지 않게 `ONLY=9.1,9.2,9.3,9.4,9.5,9.6` / `9.7..9.10` / `9.11..9.14` 로 나눈다. 진입은 **작전판 카드**로 한다.

1. **시계 고정과 튜토리얼 (9.1).** `SZF._setNow` 로 20799(토)에 맞추고 새 저장(튜토리얼 끝남)으로 개척지 화면을 연다. 작전판을 열고 지층 카드의 `NEW` 점을 확인하고 누른다. 0.4초 안에 `op.dy.tutorial` 머리줄, 판, 코어 샘플 1개 이상, 손가락 유령, 규칙 줄이 보이고 모든 칸·단추 크기가 44px 이상인지 본다. 터치로 끝까지 풀어 합금 +8, `dyf == 1`, 결과 시트의 주 단추가 "오늘의 지층"인지 본다. 닫고 다시 열어도 튜토리얼이 아니고 오늘 판이 열린다.
2. **완벽한 판 (9.2).** 오늘 판(6×6, k=7, lv3)을 `script` 순서의 실제 터치로 푼다. 각 탭 뒤 결정 수가 늘고 이웃 칸이 닫히는지 본다. 마지막 탭 후 120ms 정지, 별 3개가 순서대로 뜨는지 본다.
3. **보상 (9.3).** 합금이 `16 + 6 = 22`, 자료 +1 이다. `dyd == 20799`, `dyn == 1`(튜토리얼은 `dyn` 을 올리지 않는다)이고 결과 시트에 칩이 있다. 작전판으로 돌아오면 지층 카드가 `done`, 배지가 하나 줄었는지 본다.
4. **공유 (9.4).** `navigator.share` 를 가로채 호출을 기록한다. 공유 단추를 누르고 텍스트가 시험 17의 규칙과 맞고 URL이 들어 있는지 본다. API가 없으면 `clipboard.writeText` 로 대체한다.
5. **새로고침 (9.5).** 페이지를 다시 열고 일일을 다시 연다. `op.dy.done` 칩이 있고 열린 판이 연습판이다. 끝까지 풀어도 합금·자료가 안 변한다.
6. **헛삽·추측 (9.6).** 새 저장에서 코어 샘플로 확정되는 칸이 아닌 모름 칸을 눌러 바위가 나오게 한다. 헛삽 +1, `opHThud` 호출, 별 3 불가가 맞는지 본다. 이미 바위로 확정된 칸을 눌러도 아무 칩도 안 오르는지 본다. 두 번 연속 틀리면 힌트 단추가 맥박한다.
7. **도움 사다리 (9.7).** 줄 힌트는 단서 맥박, 칸 힌트는 고리다. 끝낸 뒤 `hintCell == 1` 이면 별 2다. `look` 칸에서는 줄 힌트 없이 말풍선 고리와 `op.dy.look` 이 뜬다.
8. **자동 (9.8).** 자동 단추를 두 번(확인 포함) 눌러 5초 안에 풀리고 별 1, 합금 6이다. 오늘 보상 기회가 소모됐는지 본다.
9. **시계 이동 (9.9).** 하루 뒤로 설정하면 새 판(`#2`)이고 연속 2다. 이틀 건너뛰면 연속이 1로 시작하고 `dyn` 은 줄지 않는다. 시계를 되돌리면 이미 받은 날은 `op.dy.got`, 아직 안 받은 날은 보상이 된다.
10. **다른 개척지 (9.10).** φ가 가장 낮은 `m23`(`dark`)과 가장 높은 `m01`(`moon`)에서 같은 판이 열리고 결정이 보인다(스크린샷 비교).
11. **화면 크기 (9.11).** 360×640, 320×568, 640×300(가로 전치), 1280×800에서 스크롤 없이 판과 바닥 단추가 보이고 칸이 44px 이상인지 잰다(PC는 52px 이상). 6×7(일)과 5×6(월·수) 모두 본다. `scrollWidth ≤ innerWidth` 를 확인한다.
12. **키보드(PC) (9.12).** 방향키로 칸을 옮기고 Enter 로 파고, H·A·Esc·S 가 동작한다.
13. **영어 (9.13).** 영어로 바꿔 열고 320폭에서 `op.dy.rule` 이 한 줄에 들어가는지 본다.
14. **손가락 빗나감 (9.14).** 칸 위에서 눌렀다가 다른 칸으로 끌고 가서 떼면 파기가 일어나지 않는다.

### A14. 위험과 남긴 것

1. **한 판 길이.** 목·금·일은 처음 사람에게 1분을 넘길 수 있고 토요일(lv3)은 몇 분이 걸릴 수 있다. 감독 결정 5(20~45초)를 어기는 요일이 있다. 완화는 힌트 사다리, 별 1 보장, 튜토리얼이다. 사람 시험 전에는 못 재므로, 운영자가 보고 `DAILY` 표의 `k`·`lv` 두 칸으로 조정한다.
2. **생성 가능성.** `minTap` 과 "lv−1 로는 안 풀림"을 동시에 요구하므로 일부 tier 에서 재시도가 늘거나 `relax` 가 발생할 수 있다. 시험 2·6이 이를 잡는다.
3. **UTC 자정은 한국 09:00.** 요일 이름을 화면에서 뺐다.
4. **별 세탁.** 새로고침으로 같은 판의 `guess` 를 0으로 다시 할 수 있다. 차이는 최대 합금 +8과 자료 1이고, 같은 판을 기억으로 푸는 것이라 이득이 작다. 막으려면 판 시작 시각을 저장해야 하는데 "벌이 없는" 원칙과 충돌해서 두지 않았다.
5. **시계 앞으로 파밍.** 로컬 단일 플레이라 하루씩 앞으로 돌려 매번 받는 길이 있다. 기존 `claim` 시계와 같은 수준의 구멍이다.
6. **클라이언트 보고.** `guess`·`hintCell` 은 신고이고 서버가 없어 못 믿는다.
7. **폰 속도.** 생성이 폰에서 느릴 수 있어 화면 첫 프레임을 막지 않고 `(day, k)` 캐시를 쓴다.
8. **`isDeduced` 의 한계.** lv3 판에서 가정이 두 겹 필요한 칸은 추측으로 센다. `g2 = 3` 으로 완화했다.

**남긴 것(이번 범위 밖)**
- ja·zh·es·pt 번역.
- 연속 일수의 긴 이정표 보상. 필요하면 `dyn` 이 이미 있다.
- 서버 하루 순위·같은 판 평균 별 수. SQL이 필요해서 제외했다.
- 사람이 푼 시간 수집 뒤 난이도 곡선 확정.

**받아들이지 않은 지적**
- **S6 "첫 탭은 고리만, 둘째 탭에서 판다"(두 번 탭 확인).** 받아들이지 않았다. 결정이 4~8개인 판에서 탭 수가 두 배가 되어 한 판 길이가 늘고 한 손 플레이가 느려진다. 대신 같은 목적을 두 가지로 해결했다: 이미 바위로 확정된 칸을 누르는 오탭은 벌점이 없고(`isDeduced`), 칸은 `click`(같은 칸에서 뗄 때) 기준이라 미끄러짐이 취소된다.
- **B3 "별 2는 `guess ≤ 2`".** 숫자는 조정해서 받아들였다. 요일 lv별 `g2` 를 1/2/3 으로 둔다. lv3에서 한 칸 가정이 두 겹 필요한 칸이 있을 수 있어서다.
- **B2 "월·화를 6×6 k6 lv1, 수를 5×6 lv2로"의 월요일.** 월은 5×6 k5 lv1 로 두었다. 입문 요일이라 작은 판이 낫고, 열자마자 풀리는 문제는 `state` 가 R2를 자동 채우지 않는 것과 `minTap` 이 막는다.

---

## 8.B 플레이 B — 보급 포드 착륙 (Supply Pod) 설계서

이 문서만 보고 구현할 수 있게 썼다. 숫자는 `node -e` 로 다시 돌려 확인했다(자동·정지 비행 수치와 사람 모델 표는 초안 작성자의 시뮬 결과이며 이번에 다시 돌리지 않았다 — 구현 때 `outpost-pod-sim.mjs` 가 다시 잰다).
파일: 규칙·거래 `38-oppod-logic.js`, 화면 `54-oppod.js/css`. `POD` 표는 `38-oppod-logic.js` 안에 둔다(22 가 아니다).

앞선 검토를 반영해 바뀐 큰 것은 여섯 가지다.
1. **천장 추가.** 포드는 시작 높이 `D` 위로 못 올라간다(`y=D` 에서 `vy=0`).
2. **첫 비행은 연습 비행.** 쿵이어도 포드를 안 쓰고 같은 포드로 다시 한다.
3. **타이머·대기 포드·미션 크레딧을 없앴다.** 규칙은 "하루 3대"뿐이다.
4. **`bs.v` 를 올리지 않는다.** 저장은 평평한 숫자 키 7개다.
5. **중력 범위를 `ga 9~30` 으로 낮추고 `D=400` 으로 했다.** 판이 길어졌다.
6. **키트는 완벽 착륙 시 3일에 1개, 그리고 하루 키트 문(`pk_d`)** 이다(감독 결정).

### B1. 한 줄 소개 + 다른 놀이와 무엇이 다른가

**보급 포드 착륙** — 하루 최대 3대, 개척지 하늘에 도착하는 무인 보급 포드를 엄지 하나로 내 허브 위 데크에 내려앉힌다. 진공이라 공기 저항이 없다. 한 번 붙은 낙하 속도는 연료로만 지운다.

| | 지층 두드리기 | 햇빛 맞추기 | 수확 쓸기 | **포드 착륙** |
|---|---|---|---|---|
| 종류 | 추리 | 추적 | 훑기 | **손 반응 조종(물리·타이밍)** |
| 입력 | 탭 | 문지르기+다이얼 | 긋기 | **누르고 있기 + 옆으로 밀기(동시)** |
| 시점 | 단면 | 반원 다이얼 | 격자 | **옆모습 + 중력** |
| 실력 | 추리 | 정밀도 | 없음 | **켜는 시점 + 연료 관리** |
| 세계 영향 | 얼음 맥 | 빛(φ) | 없음 | **중력(17곳이 다 다르다)** |

- 포드는 소모되지 않고 짐은 항상 내려온다. 못 내리면 찌그러진 포드가 우스꽝스럽게 짐만 내려놓는다.
- 한 번 방문 = 포드 1~3대 연속이다(결과 카드의 `다음 포드 ▶`). 포드 1대는 약 14~20초이고, 2대 방문은 약 30~40초다. 이 규칙을 감독 지시 5번의 "세션 20~45초"로 해석한다.
- 이 놀이는 `starship-lander` 와 이름·구성·그림이 다르다(B14).

### B2. 처음 10초

#### B2.1 장치 5가지
1. **정지 화면(0~1초).** 포드가 위쪽 집게에 매달려 살짝 흔들린다. 아래 가운데 데크의 초록 불빛 고리가 맥박친다. 포드 밑에 속도 화살표가 있다.
2. **손가락 유령.** 연습 비행(`pod_tu=0`) 동안만 보이고, 순서가 정해져 있다.
   - ① 패드 아래 띠를 누른다(불꽃이 켜진다).
   - ② 뗀다.
   - ③ 0.8초 기다린다(포드가 떨어지고 화살표가 노랑→빨강).
   - ④ 가이드 점선 높이에서 다시 누르고 왼쪽으로 민다(◀ 가 켜진다).
   - 유령은 두 번 돌고 첫 `pointerdown` 에 사라진다.
   - **단순히 "누르기"만 보이면 안 된다.** 누르고 시작하면 천장에 붙어 연료만 탄다.
3. **가이드 점선 + "여기서 눌러요".** 연습 비행 동안 항상 보인다(HUD 만, 물리·문턱·보상 불변).
4. **한 줄 글 `op.pd.tip`.** 16px 높이이고 첫 눌림에 사라진다. "눌러서 분사 · 밀어서 방향".
5. **색 신호 3종.** 글자도 숫자도 없다.
   - 속도 화살표(B8): 초록 `vy ≤ vP` / 노랑 `vy ≤ vS` / 빨강.
   - 가로 화살표(발밑): 초록 `|vx| ≤ vxP` / 노랑 `≤ vxS` / 빨강. 속도 방향을 가리킨다.
   - 데크 금빛 띠: `|dx| ≤ 12·sc` 이고 `|vx| ≤ 8·sc` 이면 **라이브로** 켜진다.
   - 이 셋을 켜는 판정은 `SZFO.pod.cues(ps)` 한 곳이고 `grade` 와 같은 문턱을 쓴다.

#### B2.2 시작 방식
- **연습 비행**(`pod_tu=0`)은 첫 `pointerdown` 에서 집게가 풀리고, 그때까지 무한 대기한다.
- **이후**에는 열린 뒤 1.0초 만에 자동으로 풀린다(0.3초 간격 점등 3번 → "철컥").
- 풀린 순간이 `tick 0` 이다. 그 순간 패드에 손가락이 있으면 입력 로그의 첫 줄(`[0,thr,side8]`)이 된다.

### B3. 규칙과 상수 표

#### B3.1 물리 (진공, 고정 60Hz)
`step` 은 `+ − × ÷` 와 `Math.round`(안전망의 `side8`)만 쓴다. `sqrt`·`sin` 은 쓰지 않는다. 정지 거리 비교는 제곱끼리 한다.

상태: `x`(14~346), `y`(다리 끝의 데크 위 높이, 시작 `D`), `vx`, `vy`(아래가 +), `fuel`.

```
// ps.assist ≥ 3 이면 입력 보정을 먼저 한다(B9)
thrOn  = thr && fuel > 0
vy    += (ga - (thrOn ? aM : 0)) * dt
fuel  -= thrOn ? rM*dt : 0
sd     = side8 / 8                                  // 정수 -8..8
if (fuel > 0 && sd != 0) { vx += sd*aS*dt; fuel -= rS*|sd|*dt }
fuel   = max(0, fuel)
x += vx*dt ;  y -= vy*dt
if (y > D) { y = D; if (vy < 0) vy = 0; ps.bump = 1 }        // 천장(집게 높이)
if (x < 14) { x = 14; vx = 0 }  if (x > 346) { x = 346; vx = 0 }
if (y <= 0) → 착지. 그 틱의 vy·vx·x 가 판정값
```
- 공기 저항·날개·회전은 없다. 자세는 그림만 기운다.
- 주분사와 옆분사는 동시에 쓸 수 있다.
- 천장에 닿으면 포드가 매달린 채 미끄러지는 코미디 연출이 나온다(B8). 천장에서 분사를 계속하면 연료만 탄다.

#### B3.2 `POD` 상수표 (`38-oppod-logic.js` 에 한 덩어리로, 숫자는 여기에만)
```js
const POD = {
  W:360, H:470, D:400, groundY:446, padX:180, padHalf:32, wall:[14,346],
  dt:1/60, maxTicks:2400, logMax:1200, side:8, podPx:44,
  aS:44, rM:18, rS:5, fuel:100,
  vxP:8, vxS:20, dxP:12, dxS:32,                       // vP·vS·aM·ga 는 G 표의 리터럴
  start:{offMin:30, offSpan:60, vxMin:6, vxSpan:16},   // x0 = 180 ± (30..90), vx0 = ±(6..22), y0 = D, vy0 = 0
  assist:{streakAt:[2,4,6], scale:1.25, fuelMul:1.2,
          guideDec:0.6, safeY:260, safeDec:0.8, safeSlack:10, safeVmin:10,
          dampY:160, dampMax:30, dampKx:0.5, dampDead:3},
  auto:{dec:0.6, floor:8, vmax:45, dead:3, gain:20, ticksPerFrame:2},
  eco:{dayMax:3, kitGapDays:3, datDay:2, datG:[0,1,2], mul:[1,1.25,1.5],
       alyBase:8, alyLv:1, prpBase:6, prpLv:1, water:20, food:6, kitToAly:15,
       odds:[0.4,0.7], streakMax:9},                   // odds 누적: 합금 40% · 추진제 30% · 물식량 30%
  G:{ /* id:[g, ga, aM, vP, vS] — B3.3 리터럴 */ }
};
```
(감독 변경: `alyBase 10→8`, `alyLv 2→1`, `prpBase 8→6`, `prpLv 2→1`, `datDay 4→2`, `kitToAly 20→15`.)

#### B3.3 17곳 중력표 (`POD.G`)
- 규칙은 다음과 같다. 런타임에 계산하지 않고 아래 리터럴을 표에 박는다(부동소수 차이를 피한다).
  - `ga = clamp(round(9 + 7·√g), 9, 30)`
  - `aM = round(26 + 1.3·ga)`
  - `vP = 9 + 0.3·ga`, `vS = 22 + 0.5·ga`
- `g` 는 설계값이다. 천문 주장이 아니다. m21·m24·m25 는 허구의 곳이다.
- 자동·정지 비행 수치는 `D=400`, 연료 100, 씨앗 2,000개로 `node -e` 시뮬을 돌린 값이다. "자동 연료"는 최악이다.
- "자유낙하"는 입력이 없을 때 바닥까지 걸리는 시간이다. 천장 제한이 없는 이론값이다.

| id | 곳 | g | ga | aM | TWR | vP | vS | 자유낙하 s | 자동 평균 s | 자동 최악 연료 | 정지 비행 최대 s |
|---|---|---|---|---|---|---|---|---|---|---|---|
| m23 | 혜성 핵 | 0.0001 | **9** | 38 | 4.22 | 11.7 | 26.5 | 9.4 | 11.4 | 59 | 23 |
| m07 | 포보스 | 0.0057 | 10 | 39 | 3.90 | 12.0 | 27.0 | 8.9 | 11.0 | 62 | 22 |
| m18·m17 | 미란다·엔셀라두스 | 0.079·0.113 | 11 | 40 | 3.64 | 12.3 | 27.5 | 8.5 | 10.7 | 64 | 20 |
| m09·m21 | 세레스·카이퍼 설원 | 0.28·0.40 | 13 | 43 | 3.31 | 12.9 | 28.5 | 7.8 | 10.1 | 66 | 18 |
| m20·m19 | 명왕성·트리톤 | 0.62·0.78 | 15 | 46 | 3.07 | 13.5 | 29.5 | 7.3 | 9.6 | 68 | 17 |
| m13·m14·m16·m12 | 에우로파(2)·타이탄·가니메데 | 1.31~1.43 | 17 | 48 | 2.82 | 14.1 | 30.5 | 6.9 | 9.3 | 70 | 16 |
| m01·m06 | 달 | 1.62 | 18 | 49 | 2.72 | 14.4 | 31.0 | 6.7 | 9.1 | 71 | 15 |
| m08 | 화성 | 3.71 | 22 | 55 | 2.50 | 15.6 | 33.0 | 6.0 | 8.5 | 73 | 14 |
| m25 | 붉은 저녁 세계 | 8.2 | 29 | 64 | 2.21 | 17.7 | 36.5 | 5.3 | 7.9 | 76 | 12 |
| m24 | 프록시마 b | 10.5 | **30** | 65 | 2.17 | 18.0 | 37.0 | 5.2 | 7.8 | 77 | 12 |

- 이 표 14행이 사이트 17곳을 모두 덮는다. m13·m14·m16·m12 는 17, m01·m06 는 18이다.
- 모든 곳에서 자동조종 2,000씨앗이 전부 완벽급(최대 `vy` 8.3, 최대 `|dx|` 4.1, 최대 `|vx|` 2.9)이다. 연료는 최악 77 이다. 어느 세계도 착륙이 가능하다.
- **가장 쉬운 곳(ga 9)** 은 느리고 떠다닌다. 길고 연료 여유가 크다. 반면 옆으로 조금만 밀어도 과보정하기 쉽다.
- **가장 어려운 곳(ga 30)** 은 빠르고 무겁다. 켜는 시점이 정확해야 하고 연료가 최악 77% 든다. 판이 짧고 박진감이 있다.
- 천장 때문에 "누르고 시작"하는 습관이 막힌다. 대신 연료가 5.5초 분량이고 이후 떨어진다.

#### B3.4 판정 문턱
`sc = assist ≥ 1 ? 1.25 : 1`.

| 등급 | 조건 |
|---|---|
| **완벽(2)** | `|dx| ≤ 12·sc` 그리고 `|vx| ≤ 8·sc` 그리고 `vy ≤ vP·sc` |
| **부드러움(1)** | `|dx| ≤ 32` 그리고 `|vx| ≤ 20·sc` 그리고 `vy ≤ vS·sc` |
| **쿵(0)** | 그 밖 전부 |

- 도우미 3단계는 완벽을 부드러움으로 깎는다(B9).
- 자동 착륙은 등급이 아니라 `'auto'` 라는 별도 값이다.

#### B3.5 한 판 길이
- 포드 1대 = 집게 대기 1.0초 + 비행 7~15초 + 결과(짐 열기) 4~5초 = **14~21초**.
- 정지 비행으로 버티면 최대 약 30초다.
- 사람 모델(B4.5) 비행 평균은 ga 9 는 11.1초, ga 18 은 8.5초, ga 30 은 7.0초다.
- 방문 단위는 B1 이다.

### B4. 씨앗과 결정성

#### B4.1 씨앗
- 포드 번호 `n` = `bs.pod_n`. `done` 이 **성공했을 때만** 오른다.
- `seed = fnv1a32('pod|' + n)`.
- 시작 조건은 `mulberry(seed ^ 0xA5A5A5A5)` 가 순서대로 정한다.
  - 1번째: 부호.
  - 2번째: `off = sign·(30 + r·60)`, `x0 = 180 + off`.
  - 3번째: `vx0` 의 부호.
  - 4번째: `|vx0| = 6 + r·16`.
- 짐은 `mulberry(seed ^ 0x5bd1e995)()` 한 값이다. `< 0.4` 합금, `< 0.7` 추진제, 아니면 물식량.
- 씨앗은 사이트 id 에 의존하지 않는다. 사이트는 중력만 바꾼다.
- **새로고침은 씨앗을 굴리지 못한다.** `start` 는 아무것도 쓰지 않는다. 비행 도중 닫았다 열면 같은 포드·같은 시작이다. 이 재도전은 의도된 규칙이다(B14). 포드당 보상은 1회이고 하루 상한이 있어 득이 작다.

#### B4.2 순수 함수 서명 (`38-oppod-logic.js`, `SZFO.pod`)
```
SZFO.pod.dayOf(ms) → int                  // = SZFO.play.dayOf (유효하지 않으면 -1)
SZFO.pod.world(id) → {id,g,ga,aM,fuel,vP,vS,vxP,vxS,dxP,dxS} | null     // POD.G 에서만. 모르는 id 는 null
SZFO.pod.seedOf(n) → uint32
SZFO.pod.make(seed, id, assist) → ps
        // ps = {x,y,vx,vy,fuel,fuel0,tick:0,done:false,ga,aM,assist,cargo:{kind},bump:0}
        // fuel0 = 100 × (assist≥1 ? 1.2 : 1). 모르는 id → null
SZFO.pod.step(ps, thr, side8) → ps        // 한 틱. ps 를 제자리에서 바꾼다(유일한 변이 함수). 도우미 3단계의 보정도 여기 안에서
SZFO.pod.grade(ps, assist) → {g:0|1|2, vy, vx, dx, onPad}
SZFO.pod.cues(ps) → {vy:'g'|'y'|'r', vx:'g'|'y'|'r', gold:boolean, guideY:number|null, danger:boolean}
        // 화면 신호의 유일한 계산(B2.1). grade 와 같은 문턱을 쓴다
SZFO.pod.replay(seed, id, assist, log) → {ok, g, vy, vx, dx, fuelLeft, ticks}
        // log = [[tick,thr(0|1),side8(-8..8)], …] tick 오름차순, 변화 시점만. 길이 ≤ 1200
        // 형식 위반·정렬 위반·maxTicks(2400) 안에 접지 못 함 → {ok:false}
SZFO.pod.autopilot(ps) → {thr, side8}     // B4.4
SZFO.pod.dayRoll(f, now) → f'             // f = {pod_d,pod_dn,pod_dd,pod_kd}. B5.2
SZFO.pod.assistOf(st) → 0..3
SZFO.pod.cargo(seed, lv) → {kind:'aly'|'prp'|'wet', amt, water?, food?}
SZFO.pod.reward({g, cargo, lv, f, kit, now, kitFree}) → {aly,prp,dat,kit,water,food,kitToAly:boolean,mul}
        // kitFree = SZFO.play.kitFree(bs, day). 완벽 + (day − pod_kd ≥ 3 또는 pod_kd=0) + kitFree 일 때만 kit 1, 아니면 aly +15(kitToAly)
SZFO.pod.view(bs, env, now) → {left, n, seed, cargo, world, assist, tu, streak, canReward, kitOk}
SZFO.pod.land(cx, res) → {ok, base, bs, d:{aly,dat,prp,kit}, grade, got, stats, left, assist, retry?}
                       | {ok:false, why}     // cx={id, base, bs, env, now}, res={n,log,auto}. why ∈ none day stale
SZFO.pod.emptyFields() → {pod_n:0,pod_d:0,pod_dn:0,pod_kd:0,pod_dd:0,pod_st:0,pod_tu:0}
```

#### B4.3 결정성
- 틱은 60Hz 고정이고 화면 프레임과 무관하다. 화면은 `acc += min(dt, 0.05)` 로 쌓아 `while (acc ≥ 1/60) tick()` 한다.
- **화면이 쓰는 `SZFO.pod.step` 이 곧 검증에 쓰는 `step` 이다.** 규칙을 화면에서 다시 구현하지 않는다. 라이브와 재생이 같은 함수이므로 어긋날 수 없다.
- 입력은 틱에 묶인 로그로만 기록한다.
  - 값이 바뀔 때만 한 줄을 넣는다(`pointermove` 가 60Hz 로 와도 `side8` 은 17단계라 거의 안 늘어난다).
  - 로그가 1,200줄에 차면 기록기가 마지막 값에 **고정**한다. 라이브 시뮬도 같은 기록기의 현재 값을 읽는다. 그래서 라이브와 재생이 어긋나지 않는다.
- `pod.done` 은 클라이언트가 보낸 등급을 믿지 않고 로그를 다시 돌린 결과만 쓴다. 로그를 조작하는 봇은 막지 못하지만 일일 상한이 피해를 가둔다(로컬 단일 플레이 허용 범위).
- `autopilot` 은 `sqrt` 를 쓴다. 이것은 입력 생성기이고 결과는 로그에 기록되므로 재생과 무관하다. 자동 착륙 결과(`auto:true`)는 재생하지 않고 가장 작은 보상만 준다.

#### B4.4 자동조종
- 세로: `a = (aM − ga)·0.6`, `vt = max(8, √(2·a·y))`, `thr = vy > vt`.
- 가로: `dx = 180 − x`, `vd = |dx|<4 ? 0 : sign(dx)·min(45, √(2·aS·0.5·|dx|))`, `e = vd − vx`, `side = |e|>3 ? sign(e)·min(1,|e|/20) : 0`, `side8 = round(side·8)`.
- 시뮬은 17곳 전부 완벽급이다(B3.3).
- 쓰임은 둘이다. 하나는 "자동 착륙" 버튼이고, 하나는 시험이다.

#### B4.5 사람 모델과 시뮬 결과 (구현 때 `outpost-pod-sim.mjs` 로)
- 모델:
  - 반응 지연 `0.20 + U(0,0.08) + 0.03·skill` 초.
  - 결정 간격 5틱.
  - 감속 오판 `bias = 1 + N(0, 0.12·skill)`(상수) × `(1 + N(0, 0.05·skill))`(결정마다).
  - 옆 입력 노이즈 `N(0, 1.5·skill)`.
  - skill 1 = 처음 몇 번 해 본 사람, 3 = 매우 서툰 사람.
- 절대 확률은 추정이다. **세계 사이 상대 차이와 도우미 효과의 방향**만 믿는다.
- 실기 보정 손잡이는 `vP`·`vS` 계수와 `fuel` 셋뿐이다.
- 2,000판, `D=400`, 문턱 `vP=9+0.3ga`, `vS=22+0.5ga`. 셀은 쿵/부드러움/완벽이다.

| 단계 | 세계 | skill 1 | skill 3 |
|---|---|---|---|
| 도우미 0 | ga 9 | 0.11 / 0.58 / 0.32 | 0.52 / 0.44 / 0.05 |
| 도우미 0 | ga 18 | 0.13 / 0.68 / 0.19 | 0.58 / 0.40 / 0.03 |
| 도우미 0 | ga 30 | 0.13 / 0.74 / 0.13 | 0.61 / 0.37 / 0.02 |
| 1단(문턱×1.25, 연료×1.2) | ga 9 | — | 0.30 / 0.56 / 0.14 |
| 1단 | ga 18 | — | 0.33 / 0.54 / 0.13 |
| 1단 | ga 30 | — | 0.34 / 0.56 / 0.10 |
| 3단(안전망, 완벽 불가) | ga 9·18·30 | — | 0.07~0.08 / 0.92~0.93 / 0 |

- skill 1 은 쿵 11~13%, 완벽 13~32% 로 목표대로다. 낮은 중력일수록 완벽이 잘 나온다(세계 간 19포인트). 보상은 세계와 무관하고 키트·자료 상한이 있어 파밍은 안 된다.
- 2단은 물리가 1단과 같고 가이드만 얹힌다. 효과는 측정하지 않았다(가이드는 HUD).
- 자유낙하에서 입력이 없으면 쿵이다.
- 처음 시도하는 사람이 "누르고 시작"하면 천장에서 연료가 5.5초 만에 바닥나 쿵이다. 그 판은 연습 비행이라 잃는 것이 없다.

### B5. 저장

#### B5.1 평평한 키 7개 (`bs.v` 불변, 1 그대로)
초안의 `bs.pod` 객체를 폐기한다. 객체는 이미 배포된 옛 페이지의 `safeExtra` 가 지우므로, 옛 탭이 한 번 정제를 지나가면 `n`·일일 상한이 0 으로 돌아간다. **평평한 숫자 키는 `safeExtra` 가 그대로 남긴다.** `bs.v` 를 올리지 않으면 옛 탭이 읽기 전용이 되는 부작용이 없다.

키 7개(`pod_n pod_d pod_dn pod_kd pod_dd pod_st pod_tu`)의 범위·기본값은 2.2절 표가 원천이다(`pod_dd` 는 0..2). 하루 키트 문은 공용 `pk_d`. sanitize·`emptyBs` 는 F 가 한다. P 는 36 을 고치지 않는다.
- 옛 저장은 읽을 때 기본값으로 채워지고 `MIG` 가 필요 없다. `v === 1` 시험은 그대로 통과한다.
- 모든 값이 `typeof 'number'` 라는 구조 시험을 둔다(`safeExtra` 호환 보증).

#### B5.2 날짜와 시계
`dayOf(ms) = floor(ms/86400000)`(UTC 날짜 번호, 1970-01-01=0). 경계는 UTC 00:00:00.000 이다. `23:59:59.999` 는 같은 날, `00:00:00.000` 은 다음 날이다.

`dayRoll(f, now)`:
- `dNow = dayOf(now)`. 유효하지 않으면 `done`·`start` 가 `why:'day'` 로 실패한다.
- `f.pod_d = SZFO.play.clampDay(f.pod_d, dNow)`. **카운터는 그대로 두고** 잠금을 최대 1일로 제한한다.
- `dNow > f.pod_d` 이면 `pod_d = dNow`, `pod_dn = 0`, `pod_dd = 0`.
- `pod_kd > dNow` 이면 `pod_kd = dNow`. 키트 잠금은 최대 3일이다.
- 시계를 거꾸로 돌려도 카운터는 0 으로 안 돌아간다. 앞으로 갔다 되돌리면 최대 하루만 막힌다. 앞으로 간 날의 3대를 미리 쓰고 되돌려도 득이 없다.
- 하루짜리 일일 상한이 있는 로컬 단일 플레이 구조상, 시계를 반복해서 앞뒤로 조작해 얻는 이득은 막지 않는다. 일일 상한과 키트 간격이 피해를 가둔다.

#### B5.3 `SZF.outpostOps.pod` (`38-oppod-logic.js`)
모든 쓰기는 `_play.tx(id, true, …)`(`fresh()` → `commit` 한 번, 실패하면 저장 불변) 안에서 한다. 성공하면 `SZF.emit('outpost', {id, kind:'pod'})` 를 낸다.

```
pod.view(id, now?) → null | {left, n, seed, cargo, world, assist, tu, streak, canReward, kitOk}
        // 읽기 전용. dayRoll 을 메모리에서만 계산한다(저장 안 씀)
pod.card(id, now?) → Card          // 7.2절. state: left==3→ready, 0<left<3→doing, left==0→wait. fresh = (오늘 pod_dn==0). isNew = pod_tu==0. n=left, m=3. hint = ['aly','prp','dat']
pod.start(id) → {ok:true, n, seed, world, cargo, assist, tu:boolean, left}
              | {ok:false, why:'none'|'day'}
        // 읽기 전용. 아무것도 소모·저장하지 않는다. 'day' = 오늘 몫 0 (연습은 항상 됨)
pod.done(id, {n, log, auto}) → {ok:true, grade:'auto'|0|1|2, got:{aly,prp,dat,kit,water,food,kitToAly}, stats:{vy,vx,dx,fuelLeft}, left, assist}
                             | {ok:true, retry:true, grade:0, stats}        // 연습 비행의 쿵
                             | {ok:false, why:'none'|'day'|'stale'}
SZF.outpostOps.badge(id) 는 그대로 — 포드는 ready 에 넣지 않는다
```

`done` 의 한 `commit` 안 순서:
1. 개척지가 없거나 `bs.v > V` 이면 `none`.
2. `f = dayRoll(…)`.
3. `n !== pod_n` 이면 `stale`(다른 탭이 먼저 착륙시켰다). `f.pod_dn ≥ 3` 이면 `day`.
4. `auto` 이면 등급 `'auto'`. 아니면 `replay(seed, id, assist, log)` 만 쓴다. `ok:false` 이거나 `log` 가 없으면 쿵으로 본다.
5. **연습 비행**(`pod_tu=0`)이고 등급이 쿵이면 **아무것도 쓰지 않고** `{ok:true, retry:true}` 를 돌려준다. 화면이 같은 포드를 다시 낸다. 자동 착륙이나 부드러움 이상이면 정상으로 정산하고 `pod_tu = 1`.
6. 정상 정산: `reward(...)`, `pod_n += 1`, `pod_dn += 1`.
   - 자료를 받으면 `pod_dd`(상한 2), 키트를 받으면 `pod_kd = dNow` 와 `pk_d = dNow`(`SZFO.play.kitTake`).
   - `pod_st`: 쿵이면 `+1`(최대 9), 부드러움·완벽이면 0, 자동이면 불변.
7. 전역 `aly/prp/dat/kit` 를 더하고, 물식량 짐이면 `base.w`·`base.f` 에 더한다(창고 상한까지만). `_play.put(c, base, bs, d)` 로 한 번에.

| 상황 | 동작 |
|---|---|
| 새로고침(착륙 전) | `pod_n` 불변 → 같은 씨앗. 저장을 안 썼으니 득실 없음 |
| 새로고침(착륙 직후) | `done` 은 터치다운 **즉시** 불린다(결과 애니메이션을 기다리지 않는다). 이미 `pod_n` 이 올랐으니 다음 포드 씨앗이다 |
| 다른 탭이 먼저 착륙 | 내 `done` 은 `stale`. 화면은 `op.pd.stale` 토스트만 |
| 같은 `done` 두 번(더블탭) | 둘째는 `stale`, 지급 없음 |
| 시계 뒤로·앞으로 | B5.2 |
| 로그 변조 | 재생 결과만 쓴다. 형식 위반·미접지는 쿵 |
| 가져오기 | `sanitize` 가 범위를 자른다 |
| 연습(practice) | `ops` 를 부르지 않는다. 씨앗은 `fnv1a32('prac|'+id+'|'+카운터)`, 저장을 안 건드린다 |

### B6. 보상과 하루 상한

#### B6.1 출처
- **하루 3대**(UTC 날짜 기준). 4번째부터 결과 카드·입구에 "내일 다시"가 뜨고, 연습은 항상 된다.
- 타이머·대기 포드·미션 크레딧은 없다. "도착하는 포드"는 설정 이야기일 뿐이다(B14).

#### B6.2 짐 (코어 레벨 `lv = env.lv`)
| 종류 | 확률 | 양(쿵 기준) |
|---|---|---|
| 합금 상자 | 40% | `8 + lv` → 9 / 10 / 11 / 12 / 13 |
| 추진제 통 | 30% | `6 + lv` → 7 / 8 / 9 / 10 / 11 |
| 물·식량 상자 | 30% | 물 20 + 식량 6(그 개척지 창고 상한까지) |

- 등급 배율 `mul = [1, 1.25, 1.5]`(쿵·부드러움·완벽), 각각 내림한다. 자동은 1이다.
- 중계 보너스·성채전 승수는 곱하지 않는다.

#### B6.3 등급별 추가
| 등급 | 추가 |
|---|---|
| **완벽** | 자료 2 + 키트 1(`dNow − pod_kd ≥ 3` 또는 `pod_kd=0`, 재고<6, **하루 키트 문 `kitFree`**) |
| **부드러움** | 자료 1 |
| **쿵·자동** | 짐만 |

- 키트 자격이 없거나 재고가 6이거나 오늘 다른 놀이가 키트를 줬으면 **키트 대신 합금 +15**(`kitToAly`)이다.
- 자료는 하루 2까지(`pod_dd` 상한). 넘으면 0이다.
- 도우미 3단계는 완벽이 안 나온다(B9). 파밍 수단이 되지 않는다.

#### B6.4 기존 경제와 비교
기준은 skill 1(쿵 .12·부드러움 .68·완벽 .20, 평균 배율 1.27)이 하루 3대를 모두 하는 경우다.

| 코어 Lv | 하루 합금(기대) | 하루 추진제(기대) | 하루 자료 | 하루 합금(이론 최대) | 코어 하루 합금(2창) |
|---|---|---|---|---|---|
| 1 | 13.7 | 8.0 | ≈ 2(상한) | 39 | 115 |
| 3 | 16.8 | 10.3 | ≈ 2(상한) | 48 | 346 |
| 5 | 19.8 | 12.6 | ≈ 2(상한) | 57 | 576 |

- 코어 합금 상한은 `CAP_PER_LV.aly(4.8)·Lv·12`(창 1개) 의 2배. 위 값은 `node -e` 로 다시 계산했다.
- 합금만 비교하면 Lv1 에서 하루 기대 12%, Lv5 에서 3.4% 다. 이론 최대는 확률이 0.1% 도 안 된다.
- 키트는 전기분해기·온실을 여는 거의 유일한 샘이므로 3일에 1개 + 하루 키트 문으로 낮췄다. 캠페인 키트는 목적지 1별당 1개다(`36-outpostrules.js:690-702`).
- 포드 보상은 `acc`(`CAP_PER_LV`)를 거치지 않고 바로 전역 자원에 더한다.

### B7. 화면

파일: `54-oppod.js` + `54-oppod.css`. 전역은 `SZF.opPod = { open(id,{from,onDone}), close(), isOpen(), _state() }`. 전체 화면 층은 기존 손놀이처럼 `ui.screen({cls:'szf-hs-layer'})` 와 `SZF.opHand`(48)를 쓴다.

- 시뮬·그림은 **캔버스 한 장 + 단일 rAF** 가 맡는다. 입자도 같은 캔버스에 그린다. 기존 `mkFx` 의 입자는 공기 저항(`drag`)이 있어 진공에 안 맞으므로 이 파일 안의 별도 입자 풀(drag 0)을 쓴다(4.3절).
- **입구는 작전판 카드뿐이다**(1절). 초안의 "포드 칩 입구 단추"는 폐지했다. 화면 안의 "오늘 {n}/{m}" 칩은 머리줄에 남는다.
- 필드 논리 좌표는 360×470, 데크 높이 `groundY=446`, 포드 그림 44px(논리).
- 화면 배율은 `scale = min(1.2, 가용높이/470, 가용폭/360)` 이고, 배경은 좌우 전체 폭으로 깐다.

#### B7.1 조종 — 패드 하나
**패드는 하나의 요소다.** `touch-action:none`, Pointer Events + `setPointerCapture`. 높이를 두 띠로 가른다. 위 띠(38%)는 옆분사만, 아래 띠(62%)는 주분사 + 옆분사다.

- 손가락이 위 띠면 `thr=0`, 아래 띠면 `thr=1`.
- 가로 `nx = (x − 패드 중심)/(패드 폭/2)`. `|nx| < 0.12` 는 0(데드존). 그 위는 `(|nx| − 0.12)/(0.88·0.8)` 을 `[0,1]` 로 자르고 부호를 붙여 8단계 정수(`side8`)로 양자화한다.
- 포인터가 패드 밖으로 나가도 캡처가 유지되고 값은 가장자리로 자른다.
- `pointerup`/`pointercancel`/`lostpointercapture` 는 `thr=0`, `side8=0` 이다.
- 기록기는 `[tick,thr,side8]` 를 값이 바뀔 때만 넣는다.

**긴 누르기 방지.** 패드·필드·층 전체에 다음을 건다.
- `user-select:none; -webkit-touch-callout:none; -webkit-tap-highlight-color:transparent`.
- `contextmenu` 에서 `preventDefault`.
- 층에 `overscroll-behavior:none`.
- 키 이벤트(Space·화살표·WASD)는 `preventDefault` 하고 `e.repeat` 는 무시한다.

닫기·자동 착륙·연습·다음 포드·계속은 전부 진짜 DOM `<button>` 이다. 패드는 연속 입력이라 감독 지시 6번의 예외다. `pointerdown` 에만 의존하고 `click` 합성에는 의존하지 않는다(캔버스 모달 클릭 함정).

**키보드(PC)**: `Space`/`↑`/`W` = 주분사, `←`/`→`/`A`/`D` = 옆분사(±8), 동시 입력 가능, `Esc` = 닫기. 결과에서 `Enter` = 확인, `R` = 연습. **마우스**: 패드에서 눌러 끌기, 터치와 같다.

#### B7.2 360×640 (기준)
| y | 높이 | 내용 |
|---|---|---|
| 0–44 | 44 | 머리줄: 닫기 `X`(44×44, x 8) · 연료 막대(폭 190, 높이 14, 앞에 불꽃 20) · 오늘 남은 칩(오른쪽) |
| 44–424 | 380 | 필드 캔버스, 배율 0.809(폭 291, 좌우 배경 확장) |
| 424–440 | 16 | 한 줄 글(`op.pd.tip`) |
| 444–584 | 140 | **패드** 폭 336(x 12): 위 띠 52(444–496) · 아래 띠 88(496–584) |
| 592–636 | 44 | **자동 착륙** 버튼(높이 44, 폭 140, 왼쪽) · 오른쪽에 도우미 아이콘(해당 시) |

- 아래 안전영역(`env(safe-area-inset-bottom)`)은 필드 높이로 흡수한다. 패드·버튼은 줄이지 않는다.
- 도우미 1단계는 연료 막대가 20% 더 길다(바 폭 ×1.2, 머리줄 안).
- 결과 카드는 필드 위에 덮는다. 폭 300, 가운데 짐 상자 64, 등급 아이콘 + 한 단어, 보상 칩 줄, 단추 높이 52.
- 필드 안 순서: 별(고정) → 먼 능선 → 지면 띠 → **내 기지 실루엣** → 데크 → 그림자 → 포드 → 불꽃·입자 → 속도·가로 화살표·가이드.

#### B7.3 320×568
- 머리줄 40, 한 줄 글 16, 패드 120(위 띠 44 · 아래 띠 76), 아래 줄 48(버튼 44).
- 필드 높이 = 568 − 40 − 16 − 4 − 120 − 4 − 48 = **336**, 배율 0.715, 포드 31.5px.
- 연료 막대 폭은 150으로 줄인다. 단추는 44 이상을 유지한다.

#### B7.4 가로 폰 (640×360)
- 3열: 왼쪽 64(닫기 위, 연료 막대 세로 14×200, 칩) · 가운데 필드(높이 360 → 배율 0.766, 폭 276) · 오른쪽 220(패드 220×200: 위 띠 70 · 아래 띠 130, 그 위 자동 착륙 44).
- 오른손 엄지 기준이다. 왼손 반전은 이번 조각 밖이다.
- 결과 카드는 필드 위에 폭 260.

#### B7.5 PC
- 층은 가운데 열 폭 최대 440, 배율 최대 1.2(1280×800 이면 1.149).
- 마우스·키보드는 B7.1. 호버 효과는 단추에만 둔다.

#### B7.6 닫기·다시 하기
- 닫기 `X` 는 머리줄 왼쪽에 둔다. 비행 중 누르면 일시정지 없이 닫는다(저장 없음, 같은 포드는 다음에 같은 씨앗으로 다시 나온다).
- 결과 카드: 오늘 몫이 남아 있으면 주 버튼 `다음 포드 ▶`, 없으면 `확인 ✓`. 보조는 `연습`(주사위 아이콘, 보상 없음). `X` 도 항상 있다.
- 연습 비행에서 쿵이면 주 버튼은 `한 번 더`다(같은 포드, 저장 불변).
- 숨은 탭·창 blur 이면 즉시 일시정지하고 시계가 멈춘다. 돌아오면 가운데에 `계속` 버튼(44)이 뜨고, 누르면 이어진다. 입력은 모두 0 으로 풀려 있다.
- 포드가 정산될 때마다 `opts.onDone(summary)` 를 부른다.

### B8. 손맛

화면 전체는 절대 흔들지 않는다. 찌그러짐·떨림은 **포드 한 개의 변형**이다. `ui.calm` 이면 입자·정지·찌그러짐·진동을 끄고 소리만 남긴다.

| 순간 | 효과 | 소리 |
|---|---|---|
| 집게 풀림 | 포드가 아래로 늘어났다(`scaleY 1.18`) 220ms 로 돌아옴, 집게 자리에서 스파크 링 | `opPdDrop` |
| 주분사 | 불꽃이 90ms 에 걸쳐 자란다(길이=가속·연료 비례). 포드가 위로 늘어남(`sY 1.06 sX .96`). 불씨 입자는 직선으로 날아가 퍼지지 않고 사라진다 | `opPdBurn`(눌려 있는 동안 90ms 간격 재예약) |
| 옆분사 | 옆구리에서 짧은 원뿔 8~12px, 포드가 최대 8° 기울고 120ms 에 풀림 | `opPdSide` |
| **천장 닿음** | 포드가 눌림(`sY .88`), 집게 높이에서 스파크 1회, 화살표가 정지 | `opPdBump` |
| 벽 닿음 | 포드가 가로로 눌림(`sX .9`), 스파크 | `opPdBump` |
| 땅이 가까움(y<90) 위험 | 속도 화살표가 빨갛게 맥박, 필드 가장자리 붉은 얇은 테두리 | `opPdWarn`(4Hz) |
| 땅이 가까움(y<90) 안전 | 화살표가 초록으로 부드럽게 맥박 | 없음 |
| 분사 + 땅 근처(y<70) | 땅 먼지가 **옆으로 포물선**을 그리며 날린다(진공이라 퍼지지 않음), 데크 불빛이 달려간다 | |
| 연료 20 미만 | 막대 주황으로 깜빡 | `opPdLow` |
| 연료 바닥 | 불꽃이 세 번 꺼질 듯 깜빡이다 사라진다, 눈 `o_o` | `opPdSput` |
| 데크 금빛 띠 | `cues.gold` 가 켜지는 순간 한 번 반짝 | |
| **터치다운 공통** | 모든 시각 요소 일시 정지(히트스톱). 틱은 이미 끝나 시뮬과 무관 | |
| **완벽** | 정지 110ms → `scaleY .72 scaleX 1.22` 스프링 360ms → 6px 되튐(그 세계 `ga` 비례) → 금빛 링 2겹 + 불꽃 입자 16개, 눈 `^ ^`, 데크 조명이 초록으로 달린다 0.8초, 짐 상자가 떠올라 뚜껑이 열리고 칩이 날아든다 | `opPdPerf`(상승 4음) + `H.hap(20)` |
| **부드러움** | 정지 60ms → `scaleY .85 scaleX 1.12` → 먼지 링(옆 포물선), 눈 `o o` 깜빡, 데크 불빛 고정 초록 | `opPdSoft` |
| **쿵** | 정지 140ms → `scaleY .55 scaleX 1.35` 납작 → **`podBent` 그림으로 교체**. 뚜껑이 포물선으로 날아가고, 안테나가 감쇠 진동(boing), 다리 하나가 빠져 굴러간다. 짐 상자가 굴러 두 번 튄다(튈 때 잔 스파크). 눈 `X X` → `@ @`. **연기는 없다(진공)** | `opPdBonk` + `H.hap(35)` |
| **자동 착륙** | 정지 없음. 포드가 부드럽게 앉고 눈 `- -`(졸린) | `opPdAuto` |
| 짐 열기 | 상자 뚜껑이 열리며 `glint` 입자, 보상 칩이 하나씩 `H.pick(i)` 오름 음계로 날아든다 | `H.pick` + `opPdCrate` |
| 결과 칩 등장 | 칩이 `pop` 1.15배 | 기존 코인 음 |

소리 정의(`54-oppod.js` 안에서 `SZF.audio.add` 로 등록 — 48·47 의 `SND` 는 건드리지 않는다):

```js
opPdDrop:[{f:140,f2:90,d:.12,ty:'triangle',v:.7},{f:700,t:.02,d:.05,ty:'square',v:.15}],
opPdBurn:[{f:90,f2:70,d:.09,ty:'sawtooth',v:.18}],
opPdSide:[{f:600,f2:380,d:.05,ty:'square',v:.1}],
opPdBump:[{f:200,f2:120,d:.07,ty:'triangle',v:.4}],
opPdWarn:[{f:880,d:.05,ty:'square',v:.18}],
opPdLow: [{f:440,d:.08,v:.22},{f:330,t:.1,d:.1,v:.22}],
opPdSput:[{f:140,f2:60,d:.2,ty:'sawtooth',v:.22}],
opPdPerf:[{f:523,d:.07},{f:659,t:.07,d:.07},{f:784,t:.14,d:.08},{f:1047,t:.22,d:.3,v:.5}],
opPdSoft:[{f:523,d:.08},{f:784,t:.09,d:.18,v:.4}],
opPdBonk:[{f:110,f2:50,d:.22,ty:'triangle',v:.8},{f:880,t:.24,d:.05,ty:'square',v:.2},{f:760,t:.34,d:.05,ty:'square',v:.16}],
opPdAuto:[{f:392,d:.2,v:.3}],
opPdCrate:[{f:660,f2:990,d:.12,ty:'square',v:.2}]
```

숨은 탭에서는 소리·rAF 가 모두 멈춘다. 반복 소리(`opPdBurn`)는 가드가 막는 동안 재예약하지 않는다.

### B9. 자동 모드 / 실패 도움 사다리

- **자동 착륙** 버튼은 아래 줄에 항상 보이는 DOM 버튼이다. 누르면 `autopilot` 이 같은 `step` 으로 대신 조종한다(틱 프레임당 2번, 약 3~5초).
  - 결과는 `grade:'auto'`: 짐만(쿵 몫), 자료·키트 없음, `pod_st` 불변. 하루 몫 1대와 `pod_n` 은 쓴다.
  - 눌러도 잃는 것이 없다.
- **한 포드 = 한 착륙**(결정). 쿵이어도 포드는 쓰이고 짐은 준다. 보상 없는 `연습`은 언제든 된다(저장 불변이라 파밍이 안 된다).
- **연습 비행**(첫 `pod_tu=0`): 쿵은 포드를 안 쓰고 같은 포드로 다시 한다. 횟수 제한이 없다. 이때는 가이드 점선이 항상 있다(보상·문턱 불변).
- **도우미 사다리**: `pod_st`(연속 쿵)로 정해진다. 부드러움·완벽이면 0 으로 돌아간다.

| 단계 | 조건(`pod_st`) | 효과 |
|---|---|---|
| 0 | 0~1 | 없음 |
| **1** | ≥ 2 | 문턱 ×1.25(`vP vS vxP vxS dxP`), 연료 ×1.2 |
| **2** | ≥ 4 | 1 + **가이드 점선**: 높이 `vy²/(2·0.6·(aM−ga))`, "여기서 눌러요". HUD 만, 물리 불변 |
| **3** | ≥ 6 | 2 + **안전망**(`step` 안, 연료 있을 때): ① `y<260`, `vy>10`, `vy² ≥ 1.6·(aM−ga)·(y−10)` 이면 주분사를 켠다 ② `y<160` 에서 옆 입력이 0 이면 `vd=clamp(0.5·(180−x), ±30)`, `e=vd−vx`, `|e|>3` 일 때 `side8=round(clamp(e/20,−1,1)·8)` ③ **완벽은 부드러움으로 깎는다**(파밍 방지) |

시뮬(B4.5): 서툰 사람(skill 3)의 쿵 확률이 도우미 0 에서 .52~.61, 1단에서 .30~.34, 3단에서 .07~.08 이다.

도우미가 켜지면 `done` 의 응답에 `assist` 가 담기고, 화면이 작은 아이콘 + `op.pd.assist` 로 알려 준다.

### B10. 그림

#### B10.1 새 아틀라스 칸
격자는 4.4절의 8×5 로 확정됐다. **3번째 줄(인덱스 3)** 을 이 놀이가 쓴다. 기존 예약칸 `pod`·`rover`·`crate` 는 3/4 위에서 본 시점이라 옆모습인 이 놀이와 안 맞는다. 쓰지 않고 그대로 둔다.

시점은 모두 **옆면 정사영**(카메라 높이=수평선, 윗면이 8° 정도 보임)이다. 투명 배경, "코팅 플라스틱 장난감 + 잉크 외곽선", Standard 뷰 변환(AgX 금지)이다.

| 이름 | 칸 | 위치(c,r) | 무엇 | 기준점(`OP_ANCHORS`) |
|---|---|---|---|---|
| `podS` | 1×1 | (0,3) | 보급 포드 옆모습: 둥근 캡슐, 짧은 다리 셋, 위 안테나, 가운데 **빈 검은 얼굴판(눈 램프 자리, 그림 없음)**, 아래 노즐 | `visor:[.50,.40]` `jet:[.50,.93]` `sideL:[.10,.55]` `sideR:[.90,.55]` `legL:[.20,.96]` `legR:[.80,.96]` `ant:[.50,.04]` |
| `podBent` | 1×1 | (1,3) | 쿵 뒤: 찌그러진 캡슐, 한쪽 다리 꺾임, 뚜껑 없음, 안테나 휨 | `visor:[.50,.42]` `lid:[.50,.10]` |
| `podOpen` | 1×1 | (2,3) | 뚜껑이 열린 포드(짐칸이 보임) | `crate:[.50,.40]` |
| `padS` | **2×1** | (3,3)~(4,3) | 착륙 데크 옆모습: 낮은 원반 데크 + 양끝 비콘 기둥 + 아래 허브 지지대. 윗면은 비워 캔버스가 초록 표시등을 얹는다 | `top:[.50,.78]` `beaconL:[.08,.30]` `beaconR:[.92,.30]` |
| `crAly` | 1×1 | (5,3) | 합금 상자(금속 잉곳이 보이는 작은 화물 상자) | — |
| `crPrp` | 1×1 | (6,3) | 추진제 통(원통 탱크 + 밸브) | — |
| `crWet` | 1×1 | (7,3) | 물·식량 상자(물방울 + 작물 표시) | — |

- 합계 8칸. 표시 크기는 포드 44 논리 px(폰에서 약 36 css px), 패드 폭 112 논리 px, 상자 48 논리 px 이다.
- 갱신 절차는 4.4절(소유자 D). **이 파일(P)은 아틀라스를 굽지 않는다.**
- **아틀라스 폴백**(못 받아졌을 때): 포드는 둥근 사각형(`#ff9a4d`) + 다리 셋, 데크는 납작한 막대, 상자는 아이콘 + 색 네모. 폴백도 눈이 달려서 캐릭터는 유지한다. P 는 이 폴백으로 먼저 끝까지 만들고 그림이 오면 칸 이름만 바꾼다.

#### B10.2 캔버스로 그리는 것
- 하늘: `H.shell` 의 하늘 그림 위에 별 점. 별은 고정이다(진공이라 깜빡이지 않음).
- 먼 능선·지면 띠(팔레트 `g`·`r`)·지평선의 얇은 밝은 선.
- **내 기지 실루엣**: `view.base.m` 의 모듈을 열(x 0~5)마다 하나씩, 키가 큰 것을 우선으로 고른다. 열 x 의 중심은 `30 + 60·x`. 허브가 있는 가운데 열(2·3) 위에 데크가 선다. 어두운 단색 실루엣이고 팔레트 `r` 를 어둡게 섞는다.

| 모듈 | 실루엣 |
|---|---|
| sol | 기울어진 얇은 패널 14 |
| hab | 돔 26 |
| tank | 원통 22 |
| gh | 유리 돔 22 |
| drill | 데릭 34 |
| elec | 상자 + 굴뚝 24 |
| smelt | 상자 + 굴뚝 28 |
| rtg | 낮은 원통 14 |
| bat | 상자 12 |
| tube | 얇은 선 4 |

  - 공사 중인 모듈은 반투명으로, 바위는 작은 둔덕으로 그린다.
  - 모듈이 없으면 빈 땅 + 데크만 선다(포드 착륙은 기지가 없어도 된다).
- 데크 표시: 목표 띠(±32)에 초록 표시등, 완벽 구간(±12)은 금색 띠.
- 포드 그림자: 데크 쪽으로 수직 투영한 납작한 타원이고 고도가 낮을수록 작고 진해진다(높이 판단 신호).
- 불꽃·분사·입자·링·눈 램프(`^ ^` `o o` `X X` `@ @` `- -` `o_o`)·속도·가로 화살표·가이드 점선.
- 입자 풀 상한 120(`ui.lo` 40).
- 눈 램프는 `podS`/`podBent` 의 `visor` 기준점에 캔버스로 그린다.
- **m14(얼음 아래 동굴)** 는 하늘 대신 "위로 열린 수직 갱"(둥근 밝은 입구 + 어두운 벽)을 캔버스로 그린다. 규칙은 바뀌지 않는다.
- **타이탄**은 진공 물리와 어긋나는 설정이지만, 이 놀이는 17곳 모두 진공 연출이다(짧은 한 줄 설정으로 둔다).

### B11. 번역 키 표 (`op.pd.*`)

ko·en 필수이고 나머지 4개 언어는 비워 두면 `SZF.t` 가 en → ko 로 폴백한다. 기존 키(`op.ui.close`·`op.ui.kit`·`op.ui.water`·`op.ui.food`·`res.prp`·`res.aly`·`res.dat`·`op.why.*`)는 다시 정의하지 않는다. `54` 파일이 `op.pd.*` 만 정의한다.

| 키 | ko | en |
|---|---|---|
| `op.pd.title` | 보급 포드 | Supply Pod |
| `op.pd.chip` | 보급 포드 {n} | Supply pods {n} |
| `op.pd.tip` | 눌러서 분사 · 밀어서 방향 | Press to burn · slide to steer |
| `op.pd.pad` | 분사 패드 | Thruster pad |
| `op.pd.fuel` | 연료 | Fuel |
| `op.pd.auto` | 자동 착륙 | Auto-land |
| `op.pd.autoRes` | 자동 | Auto |
| `op.pd.practice` | 연습 | Practice |
| `op.pd.next` | 다음 포드 | Next pod |
| `op.pd.retry` | 한 번 더 | Again |
| `op.pd.perfect` | 완벽! | Perfect! |
| `op.pd.soft` | 부드럽게! | Soft! |
| `op.pd.hard` | 쿵! | Bonk! |
| `op.pd.dry` | 연료 끝! | Out of fuel! |
| `op.pd.guide` | 여기서 눌러요 | Burn here |
| `op.pd.assist` | 도우미 켜짐 | Assist on |
| `op.pd.tomorrow` | 내일 다시 | Back tomorrow |
| `op.pd.stale` | 다른 창에서 이미 착륙했어요 | Already landed elsewhere |
| `op.pd.kitAly` | 키트 대신 합금 +{n} | Alloy +{n} instead of a kit |
| `op.pd.resume` | 계속 | Resume |
| `op.pd.today` | 오늘 {n}/{m} | Today {n}/{m} |
| `op.pd.cargo.aly` | 합금 상자 | Alloy crate |
| `op.pd.cargo.prp` | 추진제 통 | Propellant tank |
| `op.pd.cargo.wet` | 물·식량 상자 | Water & food crate |

- 화면 글자는 위 표가 전부다. 눈 표정·색·화살표로 말한다.
- 결과 카드의 한 단어(`완벽/부드럽게/쿵`)는 스크린리더용 `role="status"` 로 나간다. 눈 표정은 `aria-hidden` 이다.
- ja·zh·es·pt 는 `23-outpostlang.js` 에 나중에 넣는다. `outpost.test.mjs` 의 "빠진 키 막기"가 이 키들도 보게 한다.

### B12. node 시험 목록 (`scripts/frontier/outpost-pod.test.mjs`)

SZF 목 환경은 기존 `outpost.test.mjs` 방식(22 먼저 읽기)이다. 시계는 `_setNow(() => clock)` 를 쓴다.

| 시험 | 막는 것 |
|---|---|
| `world` 표 | 17곳 전부 `ga ∈ [9,30]`, `aM/ga ≥ 2.1`, 리터럴이 공식과 일치, 모르는 id → null |
| 결정성 | `make(seed)` 두 번 같음. 같은 로그의 `replay` 두 번 같음 |
| **라이브 = 재생** | 임의 입력 200판을 `step` 으로 돌려 로그를 기록 → `replay` 결과가 틱·`x`·`vy`·`fuel` 까지 일치. 도우미 0·1·3 모두 |
| **천장** | 시작부터 분사를 끝까지 눌러도 `y ≤ D`, `vy ≥ 0`. 연료가 끝나면 떨어져 쿵 |
| 입력 없는 자유낙하 | 절대 부드럽게 못 닿고 `x` 는 벽 안 |
| **모든 세계 착륙 가능** | `autopilot` 이 17곳 × 500씨앗에서 전부 완벽급, 연료 ≤ 85, 시간 ≤ 13초 |
| 사람 모델 경계 | skill 1 봇이 ga 9·18·30 에서 쿵 ≤ 0.20, 완벽 ≥ 0.08 |
| 도우미 | 1단 문턱 ×1.25·연료 ×1.2 정확, 2단은 물리 불변(HUD 만), 3단은 skill 3 쿵 ≤ 0.15 이고 **완벽은 부드러움으로 깎임** |
| `cues` | 화살표·가로 화살표·금빛 띠가 `grade` 의 문턱과 정확히 일치(경계값 ± 0.01) |
| 로그 기록기 | 값이 바뀔 때만 기록, 1,200줄에서 마지막 값 고정, 라이브와 재생이 같음 |
| `dayRoll` | UTC 경계 `23:59:59.999` ≠ `00:00:00.000`. 시계가 뒤로 가도 카운터 유지. 앞으로 간 `pod_d` 는 `dNow+1` 로 묶임(`clampDay`). `pod_kd` 는 `dNow` 로 묶임 |
| `reward` | 키트는 3일에 1개, 재고 6이거나 자격 없거나 `kitFree` 가 거짓이면 합금 +15, 자료 하루 2, 등급 배율 내림, 짐 양 `lv` 별(합금 `8+lv`·추진제 `6+lv`), 자동은 쿵과 같고 자료·키트 0 |
| `kit-gate` | 오늘 다른 놀이가 키트를 줬으면(`pk_d == 오늘`) 완벽이어도 키트 없이 합금 +15. 키트를 주면 `pk_d`·`pod_kd` 가 오늘이 된다 |
| `card-shape` | `pod.card()` 가 7.2절 모양, `view`·`card` 는 저장을 쓰지 않는다 |
| `sanitize` | 7개 키 범위, `__proto__` 거부, **모든 값이 number**(옛 `safeExtra` 호환), 옛 저장에 기본값 채움, `bs.v>V` 는 바이트 그대로 |
| `ops.done` 원자성 | 같은 `n` 두 번 → `stale`, 지급 두 번 안 됨. 상한 → `day`. 실패하면 저장 바이트 불변 |
| `ops.done` 로그 | 형식 위반·정렬 위반·접지 못 함 → 쿵. 클라 등급은 무시 |
| **연습 비행** | `pod_tu=0` 의 쿵은 아무것도 안 쓴다(`retry:true`, `rev` 불변). 부드러움·자동은 정산하고 `pod_tu=1` |
| 새로고침 | 저장을 다시 읽어도 `pod_n`·씨앗 불변. 착륙 뒤 읽으면 다음 씨앗 |
| `ops.view` | 호출해도 저장이 안 쓰인다 |
| 저장 크기 | 17곳 전부 가득 + 키가 `MAX_CODE` 안 |
| 비행 시간 | 자동 평균 7~12초, 정지 비행 ≤ 25초 |
| 전쟁 페이지 | `22·36·37` 이 없는 `frontier-war` 가 `pod_*` 를 바이트 그대로 보존 |

### B13. 진짜 입력 검사 대본 개요 (`scripts/frontier/outpost-pod.steps.mjs`, 10번 묶음)

`shot.mjs` 로 `?dev=outpost`(첫 거점 m01) 일회용 저장에서 시작한다. 한 번에 하나만 돌리고 `ONLY=10.1` … `10.8` 로 나눈다. 시계는 `_setNow` 로 쥔다. 진입은 **작전판 카드**.

1. **첫 착륙(터치) (10.1)**
   - 작전판의 포드 카드를 누른다.
   - 첫 1.5초 화면에 손가락 유령·한 줄 글·가이드 점선과 패드 위·아래 띠가 보이는지 본다.
   - 패드 아래 띠를 `touchStart` 로 누르면 집게가 풀린다.
   - 페이지 안에서 `SZF.opPod._state()` 를 50ms 마다 읽어 `autopilot` 의 결정대로 터치 좌표를 보낸다.
   - 터치다운 뒤 `pod_n 0→1`, `pod_tu=1`, 자원 증가, 결과 카드 `다음 포드/확인` 단추 가시 여부를 확인한다.
2. **연습 비행 쿵 (10.2)**: 천장에서 계속 누르고 있다가 연료가 끝나 쿵이 난다. `한 번 더` 가 뜨고 `pod_n` 불변, 같은 포드의 같은 시작인지 본다.
3. **긴 누르기 (10.3)**: 패드를 3초 이상 눌러도 컨텍스트 메뉴·선택·`pointercancel` 이 없다. 키는 `Space`+`←`/`→` 를 누른 채 스크롤이 안 움직인다.
4. **새로고침 (10.4)**: 비행 중 `reload` → 같은 `pod_n`·같은 시작 위치. 착륙 직후 `reload` → 다음 포드 씨앗.
5. **일일 상한·시계 (10.5)**: 3대 후 `내일 다시`가 뜨고 `pod_dn=3`. 시계를 UTC 경계 직전/직후로 밀어 풀림을 본다. 한 해 앞으로 갔다 되돌린 뒤 최대 1일만 막히는지 본다.
6. **도우미 사다리 (10.6)**: 쿵 두 번 → 1단 아이콘 + 연료 막대가 길어짐. 네 번 → 가이드 점선. 여섯 번 → 서툰 입력도 부드러움이 나오고 **완벽은 안 나온다**.
7. **화면 크기 (10.7)**: 360×640 · 320×568 · 가로 폰 640×360(패드가 엄지 자리, 겹침 없음) · PC 1280×800(`Space`·`←`·`→` 키 한 판). 단추 44px 이상, 글자 안 잘림, 패드 위·아래 띠 높이를 본다.
8. **최악 두 세계 + 일시정지 (10.8)**: 같은 포드를 m23(ga 9)과 m24(ga 30)에서 해 비행 시간·연료·화살표 색을 본다. `visibilitychange` 시뮬로 정지와 `계속` 버튼을 확인한다.

각 단계는 사진과 함께 `szf_save` 에서 `pod_*` 를 읽어 숫자를 대조한다. 엔진 함수 호출만으로는 "누를 곳이 안 보인다"(2026-12-12 위성 버튼 사고)를 못 잡기 때문이다.

### B14. 위험과 남긴 것

1. **한 포드가 20초 아래로 끝날 수 있다.** 14~21초이고 빠른 사람은 20초 아래다. 방문 단위(1~3대)로 20~45초를 맞췄다. 늘리는 손잡이는 `D`(최대 약 440, 연료 최악이 ga 30 에서 85를 넘지 않는 선), `ga` 범위, `fuel` 이다. 바꾸면 B3.3 표와 시험의 연료 상한을 시뮬로 다시 뽑는다.
2. **사람 모델의 절대 숫자는 추정이다.** 상대 차이와 도우미 방향만 믿는다. 낮은 중력일수록 완벽이 잘 나오는 경향(19포인트)이 실기에서 더 크면 `pK`(0.3)를 올린다.
3. **클라이언트 입력이라 완벽한 부정 방지는 아니다.** 재생이 숫자 위조는 막지만 로그 조작은 못 막는다. 하루 3대·키트 3일 1개·자료 2가 피해를 가둔다.
4. **비행 도중 닫기·새로고침 = 같은 포드로 재도전**이다. 의도된 규칙이다. 보상은 포드당 1회이고 상한이 있어 득이 작으며, "잃는 것 없음" 원칙과 맞는다.
5. **`bs.v` 는 안 올린다.** 평평한 7개 키는 옛 페이지의 `safeExtra` 를 통과하고, 옛 탭은 읽기 전용으로 잠기지 않는다. 옛 페이지는 범위를 검사하지 않을 뿐 값은 보존한다. 새 `sanitize` 가 읽을 때 범위를 자른다. 다만 다른 놀이가 같은 접두어(`pod_`)를 쓰면 안 된다.
6. **`starship-lander` 와의 겹침.** 그 페이지는 `<title>` 한 줄만 확인했다. 다른 점은 다음과 같다.
   - 눈 램프가 달린 장난감 **무인 포드**다.
   - **내 기지 실루엣 위 데크**에 내려온다.
   - 한 손가락 **2차원 패드**다.
   - 속도·가로속도·정렬을 **색 화살표와 금빛 띠**로 말한다.
   - 17곳 중력표가 있다.
   - "쿵" 코미디가 있다.
   - 구현 뒤 두 화면을 나란히 놓고 비교 검수를 한 번 한다. 외부 브랜드 이름은 어디에도 쓰지 않는다.
7. **남긴 것**(이번 조각 밖): 왼손 반전 패드, 포드가 도착하는 하늘 연출, 알림 점, 포드 외관 꾸미기, 서버 검증, ja·zh·es·pt 번역.

**변경 파일 요약 (P 소유)**

| 파일 | 일 |
|---|---|
| `38-oppod-logic.js` | `POD` 표, `SZFO.pod`, `SZF.outpostOps.pod.{view,card,start,done}` |
| `54-oppod.js/css` | 화면(새 파일), 소리 12개 등록, `op.pd.*` |
| `scripts/frontier/outpost-pod.test.mjs` | 시험(새 파일) |
| `scripts/frontier/outpost-pod.steps.mjs` | 진짜 입력 검사(새 파일) |
| `scripts/frontier/outpost-pod-sim.mjs` | 시뮬레이터(새 파일, B4.5 의 모델·수치로 다시 만든다) |

(36·37·45·46·22·Blender·atlas 스크립트는 P 가 쓰지 않는다 — 5.2절.)

**받아들이지 않은 지적**
- **`podS` 를 96px(@2x 192px)로 키우라는 지적.** 표시 크기가 폰에서 약 36 css px 이고 @2x 칸이 128px 이라 3× 화면에서도 css px 당 3.5 장치 px 이상이다. 칸 크기를 바꾸면 격자 전체를 건드린다.
- **비행 중 "한 번 더" 단추를 명시적으로 두라는 지적.** 같은 포드 재도전은 닫고 다시 여는 것으로 이미 되고, 포드당 보상 1회와 일일 상한이 득을 막는다. 단추를 더하면 비행 화면 요소만 늘고 이득이 없다. 대신 규칙을 B4.1·B14 에 명시했다.
- **카메라 따라가기 대안.** 천장 클램프를 택했다. 카메라는 라이브·재생에 영향이 없긴 하지만, 천장 쪽이 구현이 작고 연료 낭비에 대한 교육 효과도 있다.
- **`ga` 범위 `[9,28]`.** 시뮬로 m24 의 `ga` 를 계산하면 30 이고 연료 최악이 77 이다. 범위를 28 로 자르면 m24·m25 가 같은 `ga` 로 겹쳐 세계 차이가 줄어든다. `[9,30]` 으로 확정했다.
- **키트를 "그날 첫 착륙의 완벽"으로 제한.** 완벽 확률이 낮아 기대값이 너무 작아진다. 대신 3일에 1개 상한 + 하루 키트 문을 택했다.

---

## 8.C 플레이 C — 탐사차 길 긋기 (Rover route) 설계서

원천은 이 문서, [OUTPOST.md](OUTPOST.md) §3.4, `22`·`36`·`37` 소스다.
파일: 규칙·거래 `38-oprover-logic.js`, 화면 `55-oprover.js/css`. `RV` 표는 `38-oprover-logic.js` 안에 둔다(22 가 아니다).

난이도 수치는 임시 프로토타입(스크래치패드 `rv.js`)으로 직접 잰 것이다. 판 1500개씩이고 "(측정)"으로 표시했다. 구현 뒤에는 시험 10번이 같은 숫자를 다시 재서, 어긋나면 `RV` 표의 `rough`·`walls`·`slack` 만 고친다.

**앞선 검토에서 바뀐 것**
- 그늘 칸을 없앴다. 하루 판 시드에서 `id` 를 뺐다. `slack` 을 전 세계 3 으로 올렸다.
- `↺` 단추와 꼬리 탭 `↶` 를 없앴다. `done`·`tries` 비트를 더했다. 날짜 리셋 규칙을 고쳤다(감독: C5 의 `clampDay`).
- 칸 진입 판정을 방향식으로 바꿨다. 💡 는 순서 번호만 보여 준다.
- 키트는 첫 두 번의 ▶ 안에서 ★3 일 때만, 그리고 하루 키트 문(`pk_d`) 안에서 준다(감독).
- 아틀라스 칸은 8칸에서 5칸으로 줄였다. dat 는 하루 1 로 줄였다.
- **감독 변경:** 표본 보상을 낮췄다(합금 4~6, 추진제 4~7, 물 8·식량 3). 저장 키 이름을 `rv_*` 로 바꿨다. 입구 단추를 작전판 카드로 바꿨다.

### C1. 한 줄 소개 + 다른 놀이와 무엇이 다른가

**탐사차 길 긋기**: 개척지 바닥의 충전 패드에서 출발하는 무인 바퀴 장난감 탐사차의 길을 손가락으로 그어 표본 3개를 줍고, 전지가 떨어지기 전에 집으로 돌려보낸다. 7×10 지형, 하루 3판, 한 판 20~35초.

| | 지층 두드리기 | 햇빛 맞추기 | 수확 쓸기 | 오늘의 지층 | 보급 포드 | **탐사차** |
|---|---|---|---|---|---|---|
| 머리 쓰는 방식 | 거리 단서로 위치 추리 | 리듬·추적 | 타이밍 | 연역 퍼즐 | 반사신경·연료 | **예산 안의 경로 계획(순서 정하기)** |
| 손 | 탭 | 문지르기 | 쓸기 | 탭 | 누르고 있기 | **긋기(드래그)** |
| 시간 압박 | 없음 | 있음 | 있음 | 없음 | 있음 | **긋는 동안 없음.** 줄어드는 전지 줄만 있다 |
| 실패 | 맥 등급이 낮을 뿐 | 점수 | 점수 | | 재도전 | **없음. 별이 적을 뿐** |

탐사차는 "길을 미리 다 정하고 → 실행을 구경하는" 유일한 놀이다. 정답은 순서 하나다. 표본 3개를 도는 순서는 세 가지이고, 그중 하나만 ★3 이다.

### C2. 처음 10초

**화면에서 처음 보는 것**
- 아래 가운데에 맥박 치는 충전 패드(출발점). 위쪽에 서로 다른 모양의 표본 3개(암석·얼음·옛 기록판)가 반짝인다.
- 위쪽 줄에 가득 찬 전지 칸 줄. 갈색 울퉁불퉁 칸에는 작은 숫자 `2`.
- 손가락 유령이 **연쇄로** 긋는다. 패드에서 가장 가까운 표본 → 다음 표본 → 세 번째 표본 순서이고, 세 번째에서 집(패드)을 가리키며 끝난다.
  - 한 번에 한 구간이 약 1.5초다. 다 하고 1.5초 쉬었다가 반복한다.
  - 사용자가 지도를 누르면 유령은 영구히 사라진다.
  - 세 번째 표본에서 집을 가리키는 것은 유령 손가락이 패드 쪽으로 점선 화살 한 번 깜박이는 것이다.
- 글자는 한 줄뿐이다: "길을 그려 표본을 모아요".
- 아래 단추는 4개다: `↶` `▶`(처음엔 흐림) `💡` `자동`.
- 표본 칸 줄은 `○○○`(비어 있음)이다. 줍는 만큼 `●`로 찬다.

**하는 것**
- 패드에서 손가락을 끌어 표본에 닿는다. 표본이 튀고 소리가 나고 표본 칸이 찬다.
- `▶` 가 켜지는 조건은 "표본 1개 이상 + 집까지 돌아올 전지가 남음"이다.
  - 표본 1~2개일 때는 켜지되 **맥박 없는 평범한 색**이다.
  - **금빛 맥박은 표본 3개를 다 주웠을 때만** 한다. 처음 온 사람이 하나만 줍고 ▶ 를 누르게 두지 않기 위해서다.
- 집으로 돌아오는 길은 자동으로 이어 준다(점선 미리보기). "표본까지만 그으면 된다"고 읽히게 한다.
- ★1 로 끝난 결과 화면에는 글이 아니라 `●●○ +1` 같은 아이콘과 숫자로 "표본이 남았다"만 보여 준다. 글자는 늘리지 않는다.

### C3. 규칙과 상수 표

**지도**: `w=7, h=10`, 칸 번호 `i = y*7 + x`, 70칸. 출발 패드(BASE)는 `(3,9)` = 66번이다.

**칸 종류 `t[i]`** (그늘 칸은 폐지했다)

| 코드 | 이름 | 비용 | 지나감 | 그림 |
|---|---|---|---|---|
| 0 | 평지 flat | 1 | O | 땅 색 `pal.g`, 숫자 없음 |
| 1 | 거친 땅 rough | 2 | O | 땅 색 `pal.r` + 자갈, 숫자 `2` |
| 2 | 구덩이 crater | 막힘 | X | 어두운 타원 + 테두리 |
| 3 | 능선 ridge | 막힘 | X | 아틀라스 `rock` (아래 C10 의 `rock2` 주의 참조) |

**규칙**
1. 탐사차는 위·아래·좌·우 한 칸씩 간다. **들어가는 칸의 비용**을 낸다.
2. 전지 `B`(= 비용 합 상한). 총비용(긋은 길 + 자동 귀환) ≤ `B` 이어야 `▶` 가 켜진다.
3. 표본 칸을 지나면 줍는다. 같은 칸을 다시 지나도 비용은 다시 내고, 표본은 한 번만 줍는다. 길이 자기 길을 가로지르거나 되돌아 지나가는 것은 허용한다.
4. 길이 패드에서 안 끝나면 `▶` 가 남은 길을 `home()` 으로 잇는다(최단 비용, 타이브레이크는 고정).
5. 표본을 하나도 못 주웠으면 `▶` 는 비활성이다. 이때 예산 줄이 흔들리는 것으로만 알린다.

**긋기 규칙 (순수 함수 `extend`)**: 한 번에 **인접 칸 하나**를 넣는다. `route` 는 패드(66)에서 시작하는 칸 번호 배열이고 `route[0]` 은 지울 수 없다.

| 입력 칸 | 조건 | 결과 |
|---|---|---|
| 꼬리의 이웃이 아님 | | `far` (무시) |
| 막힌 칸 | | `blocked` (범프) |
| 꼬리 바로 앞 칸으로 되돌아감 | 꼬리가 표본 칸이 아님 | `erase` (꼬리 삭제) |
| 꼬리 바로 앞 칸으로 되돌아감 | 꼬리가 표본 칸임 | `turn` (그냥 추가, 비용 지불. 막다른 표본에서 돌아나오기) |
| 그 외 | 사용 + 비용 ≤ `B` | `add` |
| 그 외 | 초과 | `over` (줄 흔들림, 안 붙음) |

표본 칸이 꼬리일 때는 드래그로 지워지지 않고 `↶` 로만 지운다.

**지우기 단추 `↶` (↺ 는 폐지)**
- 한 번 누르면 꼬리 한 칸을 지운다.
- 0.4초 이상 누르고 있으면 0.12초마다 한 칸씩 반복해서 지운다. 끝까지 누르고 있으면 전부 지워진다.
- 꼬리를 탭해서 지우는 동작은 **없다**. 꼬리 근처를 탭하면 꼬리가 맥박만 친다. 이어 긋기 위해 손을 뗐다 다시 누른 사람의 길이 줄지 않게 한다.

**손가락 → 칸 (화면 쪽 관대함, 규칙 아님. 방향식)**
- `pointerdown` 은 꼬리(길이가 비었으면 패드) 중심에서 1.5칸 안에서만 잡힌다. 밖이면 꼬리가 한 번 맥박 친다.
- `pointermove` 마다 반복한다. 한 이벤트에 최대 12번이다.
  1. `d = 손가락 − 꼬리 칸 중심`. 지배 축(|dx| 와 |dy| 중 큰 쪽)의 방향으로 이웃 칸 `n` 을 고른다.
  2. 임계값: `n` 이 `route[len−2]`(되돌아감)면 `0.85·cell`, 아니면 `0.5·cell` 이다. 지배 축 성분이 임계값 미만이면 멈춘다.
     - 되돌아감 임계값이 더 큰 이유는 진입 직후 손가락이 경계에 있어서 손 떨림만으로 지워지는 것을 막으려는 것이다. 칸 32px 에서 약 11px 의 안전 폭이다.
  3. `extend(board, route, n)` 을 부른다. `add`·`erase`·`turn` 이면 꼬리가 바뀌므로 같은 손가락 위치로 다시 1번부터 한다.
  4. `blocked`·`over`·`far` 이면 같은 칸에 대해 0.25초에 한 번만 범프·흔들림을 내고 멈춘다.
- 칸 크기가 작은 화면(32px)에서도 "반 칸 이상 밀기"라 동작한다. 엄지 폭은 판정에 관계없다.
- 입력은 규칙 함수 `extend` 만 부르고 화면은 규칙을 다시 구현하지 않는다.

**전지 줄 (예산 표시)**: `B` 개의 칸.
- 칸 폭(피치): `pitch = clamp(floor((W−76)/B), 7, 9)`, 칸 높이 14px. 360px·B=31 → 9, 320px·B=31 → 7(217px).
- 채움 = 쓴 비용 `used`. 빗금 외곽선 = 꼬리에서 집까지의 최단 비용 `reserve = dHome[tail]`. 빈 외곽선 = 자유 칸 `free = B − used − reserve`.
- 색: `free ≥ 3` 청록(#7ce7ff), `0 ≤ free ≤ 2` 호박(#ffcf5a), `free < 0` 빨강(#ff6b6b). 긋는 선도 같은 색이다.
- 빨강이면 `▶` 에 자물쇠가 뜨고 `↶` 가 맥박 친다.
- 오른쪽에 남은 칸 수(숫자만)와 표본 3칸 `○●`.

**표본 3개와 별**

| 종류 | 그림 | 보상 |
|---|---|---|
| rock | 회색 결정 | 합금 aly |
| ice | 청록 덩어리 | 추진제 prp |
| chip | 금색 옛 기록판 | 자료 dat (하루 1, C6) |

종류 배정은 씨앗으로 섞는다(3개가 서로 다르다).

| 별 | 조건 |
|---|---|
| ★0 | 자동, 연습 |
| ★1 | 표본 1~2개 + 귀환 |
| ★2 | 표본 3개 + 귀환 (비용 ≤ `B`) |
| ★3 | 표본 3개 + 귀환 + 총비용 ≤ `opt + 1` |

**한 판 길이**: 긋기 5~12초 + 재생 4~7초 + 결과 2~3초 = 약 12~22초이고, 두세 번 고쳐 긋는 경우를 감안해 20~35초로 본다.
- 재생: `step = clamp(6/n, 0.15, 0.25)초`(n = 걸음 수). 걸음만 보면 n=31 이 6.0초, n=24 이상이 6초 안쪽이다.
- 표본 줍기마다 0.28초 정지가 더해져 최대 약 6.9초다.
- 지도를 한 번 누르면 ×2.5 배속, 한 번 더 누르면 끝으로 건너뛴다(결과는 이미 저장됨). 건너뛰기 단추는 따로 두지 않는다.

**하루 3판(슬롯)**
- 슬롯 `k = 0,1,2`. 슬롯 k 가 열리는 조건은 `k = 0` 이거나 `k−1` 의 `done` 비트가 1 인 것이다.
- `done` 은 그 슬롯에서 `go` 가 한 번이라도 성공하면 1 이다. 수동·자동을 가리지 않고, 지불이 0 이어도 1 이다.
- 한 슬롯 안에서는 몇 번을 다시 해도 된다. 보상은 이미 낸 것을 넘는 부분만 나온다(C6).
- 연습 판: 세 슬롯이 모두 `done` 이면 열린다. 씨앗 `fnv1a32('rvp|'+day+'|'+n+'|'+sec)`(n 은 메모리 카운터), 저장·보상 없음, 표시 `op.rv.prac`.

**세계별 표 `RV` (17곳 전부, `38-oprover-logic.js` 안에)**

| sec | rough | walls | slack | aly(표본 1개) | prp(표본 1개) | 해당 곳 |
|---|---|---|---|---|---|---|
| 1 | 0.16 | 3 | 3 | **4** | **4** | m01 m06 |
| 2 | 0.20 | 4 | 3 | **4** | **5** | m07 m08 m09 |
| 3 | 0.24 | 4 | 3 | **5** | **5** | m12 m13 m14 m16 m17 |
| 4 | 0.28 | 5 | 3 | **5** | **6** | m18 m19 m20 m21 |
| 5 | 0.32 | 5 | 3 | **6** | **7** | m23 m24 m25 |

(감독 변경: 합금 6·6·7·8·9 → 4·4·5·5·6, 추진제 7·8·9·10·11 → 4·5·5·6·7. 추가로 `RV.water = 8`, `RV.food = 3`, `RV.kitToAly = 12`.)

- 보상 숫자는 표에 정수로 직접 넣는다(배율 계산식은 쓰지 않는다). `RV[sec].aly`·`RV[sec].prp`.
- 자동의 보상은 `floor(aly/2)`, `floor(prp/2)` 로 sec별 2/2, 2/2, 2/2, 2/3, 3/3 이다.
- 어두운 곳(φ<0.1, 10곳)은 `rough += 0.05`, 머리등 원뿔이 꼬리 주변만 밝히는 분위기 연출이 더해진다. **비용 숫자·종류 판독은 항상 보인다**(어두움은 정보를 가리지 않는다).
- 가장 쉬운 곳은 m01·m06(밝은 평원, 거친 땅 0.16, 벽 3개). 가장 어려운 곳은 m23(어두운 혜성 껍질, 거친 땅 0.37, 벽 5개)이다. 둘 다 같은 생성기·같은 수락 조건으로 만들어지고 `slack` 도 같다. 어려움은 `rough`·`walls` 의 차이에서만 나온다.
- 탐사차의 껑충뛰기는 **연출만** 하고 규칙·비용은 같다. 2칸 도약은 없다. `hopPx = clamp(round(4·sqrt(4/g)), 4, 16)` 이다(g 는 연출용 중력, m/s²).

| 곳 | g | hopPx | 곳 | g | hopPx |
|---|---|---|---|---|---|
| m01 | 1.62 | 6 | m18 | 0.079 | 16 |
| m06 | 1.62 | 6 | m19 | 0.78 | 9 |
| m07 | 0.0057 | 16 | m20 | 0.62 | 10 |
| m08 | 3.71 | 4 | m21 | 0.5 | 11 |
| m09 | 0.28 | 15 | m23 | 0.001 | 16 |
| m12 | 1.43 | 7 | m24 | 11 | 4 |
| m13 | 1.31 | 7 | m25 | 9.8 | 4 |
| m14 | 1.31 | 7 | m16 | 1.35 | 7 |
| m17 | 0.113 | 16 | | | |

- g<0.3 (m07·m09·m17·m18·m23)은 호의 꼭대기에서 30% 구간 멈추며(느린 체공) 같은 한 걸음 시간 안에 끝난다.
- g≥3 (m08·m24·m25)은 거의 낮고 빠른 종종걸음이고 착지 찌그러짐이 크다.

**난이도 측정 (판 1500개씩, 그늘 칸 없는 새 판, 전 sec slack 3)**

사람 모델 = "가까운 표본부터 + 구간마다 최단 경로". 잡음 `p` 는 구간마다 확률 `p` 로 +1 비용(그중 30%는 +2)이다. ★2↑ / ★3 비율(%)은 다음과 같다.

| sec | p=0 | p=0.2 | p=0.4 | opt 평균 | B 최대 |
|---|---|---|---|---|---|
| 1 | 78 / 26 | 58 / 19 | 40 / 10 | 20.8 | 31 |
| 2 | 77 / 26 | 58 / 18 | 38 / 10 | 21.1 | 31 |
| 3 | 78 / 27 | 58 / 19 | 39 / 10 | 21.6 | 31 |
| 4 | 74 / 26 | 56 / 17 | 37 / 9 | 21.7 | 31 |
| 5 | 76 / 25 | 55 / 18 | 38 / 9 | 21.7 | 31 |

- 폴백 0건(밝은 곳 5 sec 전부, 어두운 곳 sec1·3·5). `make` 평균 0.42ms(sec5 어두운 곳). 첫 판 `B` 최대 26, 폴백 0건.
- 초안은 sec3~5 가 slack 2 였다. 잡음 p=0.2 에서 ★2 가 37~39% 로 떨어져 slack 3 으로 올렸다.

### C4. 씨앗과 결정성

전부 `38-oprover-logic.js` 의 `SZFO.rover` 블록(순수, DOM·시계·`Math.random`·`Date` 없음). 난수는 `SZFO.play.mul`(= `mulberry`)과 `SZFO.play.fnv`(= `fnv1a32`)만 쓴다.

```
SZFO.rover.dayOf(ms)             → SZFO.play.dayOf(ms)          // UTC 날짜 번호. 기존 SZF.util.dayNum(로컬 달력)은 쓰지 않는다
SZFO.rover.effDay(rv_d, ms)      → max(clampDay(rv_d, dayOf(ms)), dayOf(ms))      // C5
SZFO.rover.seedOf(day, k, sec)   → fnv1a32('rv|' + day + '|' + k + '|' + sec)   // 사이트 id 는 안 넣는다
SZFO.rover.make(seed, {sec, bright, first}) → Board
   Board = { v:1, w:7, h:10, t:[70], base:66, s:[{c,kind:'rock'|'ice'|'chip'} ×3],
             B, opt, slack, order:[0..2], bright, first, fb:0|2 }       // fb = 폴백 여부
SZFO.rover.dist(board, src)      → {d:[70], prev:[70]}                   // Dijkstra
SZFO.rover.solve(board)          → {opt, cyc:[3], bestOrder:[0..2], walk:[cells], greedy:{cost, order}}
SZFO.rover.extend(board, route, cell) → {status, route}                  // C3 표
SZFO.rover.home(board, route)    → [cells]                               // 꼬리에서 패드까지 (타이브레이크 고정)
SZFO.rover.judge(board, route, {auto}) → {ok, why?, walk, cost, got:[idx], stars, vec:{aly,prp,dat,water,food,kit}}
SZFO.rover.autoRoute(board)      → route
SZFO.rover.pay(board, res, auto, paid, ctx) → {vec, diff}
SZFO.rover.pack(r) / unpack(n)                                           // C5
```

**make 알고리즘** (시도 `j = 0..59`, `r = mulberry(fnv1a32(seed + '|g' + j))`)
1. `t` 70칸을 0 으로. `rp = RV[sec].rough + (bright ? 0 : 0.05)`.
2. 거친 땅 덩어리 `nb = 2 + (sec ≥ 3 ? 1 : 0)`개: 중심 `cx=floor(r·7), cy=floor(r·8)`. `|dx|+|dy| ≤ 2` 인 칸을 확률 `min(.9, rp·3.2)` 로 1.
3. 벽: `n = first ? 1 : RV[sec].walls`개. `hor=r()<.5, len=2+floor(r()·2), x=floor(r()·7), y=floor(r()·8), ty = r()<.5 ? 2 : 3`. `x<7, y<9` 인 칸만 설정(맨 아랫줄은 늘 비운다).
4. 패드와 이웃 3칸(59, 65, 67)을 0 으로.
5. 패드에서 Dijkstra. 거리 띠 `[[3,5],[4,7],[5,9]]`(첫 판 `[[3,5],[4,7],[5,8]]`)마다 후보 중 앞서 뽑은 표본과 맨해튼 ≥ 3 인 칸을 `floor(r()·len)` 로 고른다. 띠가 비면 이 시도는 실패. 종류는 `[rock,ice,chip]` 순열 6개 중 `floor(r()·6)`.
6. `solve` 로 `opt`, 세 순환의 `cyc`, `spread = max(cyc) − min(cyc)`, 욕심쟁이 비용 `g`.
7. 수락 조건 (`trap = (seed % 100) < 70`):
   - 일반 판: `opt ≤ 28`. 시도 0~39 는 추가로 `spread ≥ 3` 과 (`trap` 이면 `g > opt + 1`)를 요구한다. 시도 40~59 는 `opt ≤ 28` 만 요구한다.
   - 첫 판: `opt ≤ 20`.
8. `B = opt + slack`(일반 판 `slack = 3`, 첫 판 6).
9. 60번째에도 못 만들면 폴백: 빈 들판(`t` 전부 0), 표본 `(1,6) (5,5) (3,2)`, 종류는 같은 순열, `B = opt + 3`, `fb = 2`. 늘 유효하다.

**solve**
1. 패드와 표본 3개, 4점에서 각각 Dijkstra(배열 스캔 O(V²)). 거리표 `D[4][4]`.
2. 표본 3개를 도는 순열 6개의 `D[0][a] + D[a][b] + D[b][c] + D[c][0]` 의 최솟값 = `opt`. 닫힌 순환은 방향 반대가 같아서 서로 다른 값은 3가지(`cyc`). `bestOrder` = 최솟값 순열(동률은 앞선 순열).
3. 정확성: 재방문을 허용하는 걷기에서 모든 표본을 지나는 최단 닫힌 걷기 = 최단 경로를 잇는 순열의 최소(삼각 부등식, Dijkstra 거리는 이미 최단). 표본이 3개라서 열거가 곧 전수다.
4. 판 하나당 `solve` 는 메모리 캐시한다.

**같은 입력 = 같은 결과를 지키는 법**
- 입력은 `(day, k, sec, bright)` 와 `first` 뿐이다(사이트 id·기기·시계 없음).
- 시도 수 `j` 가 난수 씨앗에 들어가므로 같은 씨앗은 같은 시도열이다.
- Dijkstra 는 엄격 부등호 + 낮은 칸 번호 순 스캔 + 이웃 순서 고정(위·오른쪽·아래·왼쪽)이라 타이브레이크가 같다.
- 보드는 `(day, k, sec, bright)` 의 함수이므로 **같은 sec·같은 밝기 반의 모든 개척지는 같은 날 같은 판**을 받는다. 계정이 어느 사이트를 열든 슬롯의 기록은 계정 단위다.
- 시험이 두 번 만들어 `JSON.stringify` 가 같음을 본다.

### C5. 저장

**새로고침이 판·보상을 바꾸지 않는 이유**
- 판은 `(day, k, sec, bright, first)` 의 순수 함수이고 저장된 슬롯 상태만으로 정해지므로 시작을 저장할 필요가 없다. `start` 트랜잭션은 없고 `go` 하나만 쓴다.
- `▶` 를 누르는 순간 결과를 저장에 **먼저** 적고 연출은 그 뒤에 한다. 재생 도중 새로고침해도 이중 지급·유실이 없다.

**bs 에 더할 필드 (숫자 5개 평면 필드, `v` 는 그대로)** — 이름은 2.2절이 원천(`rv_d rv_f rv_0 rv_1 rv_2`).

| 키 | 범위 | 기본 | 뜻 |
|---|---|---|---|
| `rv_d` | 0..1e6 정수 | 0 | 상태가 속한 UTC 날 번호(0 = 한 번도 안 함) |
| `rv_f` | 0..1e6 | 0 | 처음 `go` 한 날 번호(첫 판 쉬운 판용) |
| `rv_0` `rv_1` `rv_2` | 0..2^24−1 | 0 | 슬롯별 기록 한 정수 |

`pack` 비트(총 24비트):

| 비트 | 필드 | 값 |
|---|---|---|
| 0–4 | aly | 0..20 |
| 5–9 | prp | 0..20 |
| 10 | dat | 0/1. **실제로 지급된 경우에만** 1 |
| 11–14 | water | 0..12 |
| 15–17 | food | 0..4 |
| 18 | kit | 0/1. **실제로 지급된 경우에만** 1 |
| 19–20 | stars | 0..3 |
| 21 | done | 0/1 |
| 22–23 | tries | 0..3 |

- `sanitize`(F 가 36 에서)는 `rv_d rv_f rv_0 rv_1 rv_2` 를 `case` 로 받아 정수·범위로 정리한다. 범위를 넘으면 0 으로 만든다. 모르는 키를 범위 없이 통과시키는 `safeExtra` 에 의존하지 않는다.
- 필드별 범위를 넘는 비트 값(예: aly > 20, water > 12)이 있으면 그 슬롯 정수를 통째로 0 으로 만든다. `emptyBs` 에 다섯 값을 0 으로 넣는다. (비트 필드 검사 함수 `unpack` 은 R 의 `SZFO.rover.pack/unpack` 이고, F 는 정수·범위만 본다. 필드 검사는 `go`/`card` 가 `unpack` 으로 한다.)
- `rv_*` 를 다른 개척지 코드가 지우지 않는지는 시험 8번이 막는다.

**날 키 · 시계**
- 날 키 = `dayOf(SZF.now())` = UTC 날짜. 한국 시각 09:00 에 바뀐다. **기존 `SZF.util.dayNum`(로컬 달력)은 쓰지 않는다.** 포드·일일 미션과 날이 갈리는 시각은 같다(셋 다 UTC).
- 화면에 "새 판까지 N시간"을 UTC 기준으로 보인다: `op.rv.until`, `SZFO.play.hoursLeft(now)`. 3슬롯을 다 마친 뒤 결과 줄에 보인다.
- `effDay(rv_d, ms)`: `dn = dayOf(ms)`. `max(clampDay(rv_d, dn), dn)`.
  - 시계가 하루 이내로 되돌아가면 `rv_d = dn+1` 이 남는데 날은 `rv_d` 를 따르므로 판·슬롯이 그대로다.
  - 이틀 이상 앞으로 갔다 되돌리면 `rv_d` 가 `dn+1` 로 묶여 **슬롯 기록은 지켜지고** 최대 하루만 내일 판을 하게 된다(감독: 포드와 같은 규칙).
  - 이틀 앞 상태를 이용한 보상 중복은 하루 상한이 작아서(C6) 감수한다(C14).

**`SZF.outpostOps.rover`** (`38-oprover-logic.js`, `_play.tx(id, true, …)` 한 commit)

```
view(id, now?)   → { day, until, slots:[{k, open, done, stars, tries, paid:{…}}], cur:0..2|3,
                     practice:boolean, board, hintAuto:boolean }          // 읽기 전용, 저장 안 씀
go(id, {d, k, route, auto})
                 → {ok:true, res:{walk, cost, got, stars, B, opt}, pay:{aly,prp,dat,water,food,kit},
                    k, same:boolean} | {ok:false, why}
                    why ∈ 'stale' | 'locked' | 'over' | 'none' | 'bad'
card(id, now?)   → Card    // 7.2절. fresh = 슬롯 0 이 done 아님. state: 슬롯 0~2 모두 done → done, 일부 → doing, 없음 → ready. n = done 슬롯 수, m = 3, stars = 오늘 최고 별. hint = ['aly','prp','dat']
```
(초안의 `dot(id)` 는 폐지 — 1.7절.)

`view` 도 `go` 와 같은 규칙으로 `day` 를 계산해 읽되 쓰지는 않는다(`rv_d !== day` 이면 슬롯 값을 0 으로 간주).

`go` 의 순서:
1. `day = effDay(rv_d, now)`. 클라이언트가 보낸 `d !== day` 이면 `stale`(화면은 판을 다시 불러온다).
2. `if (rv_d !== day) { rv_0 = rv_1 = rv_2 = 0; rv_d = day }`. (`rv_f` 는 유지. 날이 실제로 바뀐 경우의 리셋이다. 앞선 날 묶음은 `effDay` 가 이미 처리했다.)
3. `k` 는 정수 0~2, 슬롯이 열려 있어야 한다(`k=0` 이거나 `unpack(rv_[k−1]).done`). 아니면 `locked`.
4. 판은 저장 쪽이 `make(seedOf(day, k, sec), {sec, bright: phi ≥ 0.1, first: k===0 && (rv_f===0 || rv_f===day)})` 로 다시 만든다. **클라이언트가 보내는 것은 `route`(칸 번호 배열)뿐이고 별·보상은 안 믿는다.**
5. `route` 검증: `route[0] === base`, 정수, 길이 ≤ 64, 각 이웃 칸 이동, 막힌 칸 없음. 나머지 길(귀환)은 `home()` 이 잇고 총비용이 `B` 이하여야 한다. 아니면 `bad`/`over`/`none`. `auto:true` 면 길을 `autoRoute` 로 직접 만든다.
6. `judge` → `vec` 를 만든다. 보상 정의는 C6. `tries_before = unpack(rv_[k]).tries`.
   - 별은 `auto` 이면 0 으로 쓴다.
   - `kit` 자격: `!auto && stars === 3 && tries_before < 2 && 오늘 세 슬롯 어디에도 kit 비트가 없음 && SZFO.play.kitFree(bs, day)`. 하루 키트 문이 막혀 있고 위 나머지 조건은 맞으면 키트 대신 합금 `RV.kitToAly`(12)를 `vec.aly` 에 더한다.
   - `dat` 자격: `chip 을 주움 && !auto && 오늘 세 슬롯 어디에도 dat 비트가 없음`.
7. `pay = max(0, vec − paid[k])` 를 성분별로 구한다(kit·dat 는 위 자격 비트가 곧 이진 지급량).
8. 쓰기: `paid[k]` 를 성분별 `max` 로 올린다. `stars[k] = max(stars[k], manual stars)`. `done = 1`. 수동이면 `tries = min(3, tries+1)`. `rv_f = rv_f || day`.
   - 전역 `res.aly/prp/dat` 에 더한다(`_play.put` 이 `prp` 도 처리한다).
   - 지금 열린 개척지 `id` 의 `base.w`·`base.f` 에 물·식량을 `steady(...).water.cap`·`food.cap` 까지 잘라 더한다. `bs.kit = min(6, kit + pay.kit)` 와 `pk_d = day`(`SZFO.play.kitTake`).
   - 지불 기록 `paid` 에는 상한에 잘린 양이 아니라 **받을 자격이 있는 양**을 적는다(소비한 뒤 되돌려 받지 않게).
9. 아무것도 안 바뀌면(`pay` 전부 0, 별 향상 없음, `tries` 가 이미 3 이고 `done` 이 이미 1) 쓰지 않고 `same:true` 와 `res` 만 돌려준다(연출용).
10. 성공하면 `SZF.emit('outpost', {id, kind:'rover'})`.

**새로고침·다른 탭·다른 기기**
- 긋던 길은 저장하지 않는다(메모리). 판은 같다.
- 재생 중 닫거나 새로고침하면 결과 장면을 놓친다. 그래서 `go` 성공 직후 `sessionStorage.szf_rv_last = {id, day, k, pay, stars}` 를 쓰고 재생이 끝나면 지운다. 다시 열었을 때 이 값이 있으면 슬롯 칩의 별과 "방금 +N" 칩을 한 번만 보여 주고 지운다(연출용이며 권위 있는 값이 아니다).
- 다른 탭: `tx` 가 먼저 `SZF.save.sync()` 로 최신을 읽는다. 같은 슬롯을 두 탭에서 하면 차액만 지불이라 이중 지급이 없다. 한 탭이 날짜를 넘기면 다른 탭의 `d/k` 불일치로 `stale`.
- 다른 기기: `bs` 는 이긴 저장이 통째로 간다. 오래된 저장이 이기면 `rv_*` 가 되돌려져 보상을 한 번 더 받을 수 있다. 코어 `claim` 과 같은 노출이다(C14).

### C6. 보상과 하루 상한

**슬롯당 최대 지불 `vec`**

| 항목 | 규칙 | sec1 | sec5 |
|---|---|---|---|
| rock 줍기 | aly = `RV[sec].aly` | 4 | 6 |
| ice 줍기 | prp = `RV[sec].prp` | 4 | 7 |
| chip 줍기 | dat 1. **하루 계정 전체 1회**(C5 6단계) | 1 | 1 |
| ★2 이상 | 열린 개척지에 물 +8, 식량 +3 (저장 상한까지만 들어간다) | 8 / 3 | 8 / 3 |
| ★3 + 그 슬롯 첫 두 번의 ▶ 안 | 키트 +1. 하루 계정 전체 1회 **+ 하루 키트 문**(세 놀이 합쳐 1개). 문이 막히면 합금 +12 | 1 | 1 |
| 자동 | 줍은 표본마다 aly·prp 의 절반(내림). chip 0, 물·식량 0, 키트 0, 별은 올리지 않음 | aly 2 / prp 2 | aly 3 / prp 3 |

시한 보너스(조율 같은 몇 시간짜리 효과)는 넣지 않는다. 조율은 패널 전력에만 곱해져서 φ<0.1 인 10곳에서 쓸모가 없고, 새 시한 시스템은 정산 코드(`advance`)를 건드리게 된다. 발견은 즉시 효과(물·식량·키트)로 한다.

**하루 최대 (슬롯 3개 × 최대)**

| | aly | prp | dat | 물 | 식량 | 키트 |
|---|---|---|---|---|---|---|
| sec1 | 12 | 12 | 1 | 24 | 9 | ≤1 (공용) |
| sec5 | 18 | 21 | 1 | 24 | 9 | ≤1 (공용) |

**기존 경제와 비교** (3절의 표가 원천)
- 코어 산출은 얼음 8 prp/h · 제련 6 aly/h × 레벨이고, 수령은 8~12시간 한도다. Lv1 한 번 수령 = prp 64~96, aly 48~72이다.
- 탐사차 하루 최대는 Lv1 한 번 수령의 prp 12÷96~21÷64 = 13~33%, aly 12÷72~18÷48 = 17~38% 이다. 하루에 두 번 수령하면 절반이다. Lv3 이상이면 한 자릿수 % 다.
- 건설비(패널 10 aly, 거주 24, 제련로 42)로 보면 패널 한두 개분이다.
- dat 는 하루 1 이다. **감독 결정: 세 새 놀이 합산 하루 dat ≤ 4**(지층 1·포드 2·탐사차 1).
- 키트는 오늘 계정 전체 1개이고 `bs.kit` 상한 6, 거기에 세 놀이 공통 하루 문이 더해진다. 키트 자격을 "첫 두 번의 ▶ 안 ★3"로 묶은 이유: 순환이 3가지뿐이라 ★3 은 재시도 3번이면 사실상 확정이다. 키트까지 그렇게 쉽게 주면 순서 퍼즐이 아니라 단순 반복이 된다. ★3 자체는 몇 번이든 재도전해서 받을 수 있다(별은 보상 외에 뿌듯함이다).
- 파밍 불가: 판은 하루 3개로 고정이고 같은 판 반복은 개선분만 지불한다. 다른 개척지를 골라도 슬롯은 계정 전체라 한 날 3슬롯을 넘지 못한다. 성분별 `max` 라서 sec1 에서 한 뒤 sec5 에서 다시 해도 합계는 sec5 의 최대를 못 넘는다.
- 사이트 선택 가능성: 보드는 `(sec, bright)` 의 함수이므로 사람이 먼 곳(sec 큰 곳)에서 하는 것이 보상 면에서 최적이다. 이는 의도로 인정한다(먼 곳이 보상이 큰 설계이고 상한은 계정 단위).

### C7. 화면

새 파일: `55-oprover.js` + `55-oprover.css`. 전역 `SZF.opRover.open(id, {from, onDone})`. `SZF.opHand`(48)의 `shell · xBtn · btn · mkFx · pop · sfx` 를 그대로 쓴다.

**입구는 작전판 카드뿐이다**(1절). 초안의 `45-outpost.js` 작업 바 `E.aRv` 단추는 폐지했다. 그래서 "작업 바 폭" 위험(C14)도 사라졌다.

**입력 구조**
- 지도는 `<div class="rv-map" tabindex="0" role="application" aria-label=…>` 하나(안에 `<canvas>` 한 장). `touch-action:none`, Pointer Events(`pointerdown/move/up/cancel` + `setPointerCapture`). 한 손가락만 쓴다.
- 단추는 전부 진짜 `<button>`(`ui.press`)이므로 canvas-모달 클릭 함정에 안 걸린다. `H.shell` 이 쓰는 기존 `szf-hs` 레이어를 그대로 써서 새 모달 클래스가 없다.
- 꼬리 끝에 **손가락 밖으로 삐져나오는 큰 마커**(반지름 0.5칸 + 글로우)를 둔다. 엄지가 꼬리를 가려도 전지 줄(윗줄)에 같은 색 상태가 있다.

**크기 공식** (보이는 화면 높이 `H` 는 `visualViewport.height`, 없으면 `innerHeight`. `safe` = `env(safe-area-inset-bottom)`)

```
cell = clamp(min(floor((W−16)/7), floor((H−44−26−6−62−safe)/10)), 26, 56)
```

| 뷰포트 | cell | 지도 | 전체 사용 높이 |
|---|---|---|---|
| 360×640 | 49 | 343×490 | 628 |
| 360×560 | 42 | 294×420 | 558 |
| 320×568 | 43 | 301×430 | 568 |
| 320×460 | 32 | 224×320 | 458 |
| 390×844 (safe 34) | 53 | 371×530 | 702 |

**세로 폰 360×640 (위에서 아래로)**

| y(px) | 높이 | 내용 |
|---|---|---|
| 0–44 | 44 | `✕` 44×44(왼쪽), 현장 이름(가운데, 12px), 오늘 슬롯 3칸(오른쪽, 각 ★ 수. 눌러서 전환하는 진짜 버튼, 잠긴 칸은 비활성) |
| 44–70 | 26 | 전지 줄 + 남은 수 + 표본 3칸 |
| 76–566 | 490 | 지도 `cell=49`, 7칸 = 343px, 좌우 8.5px |
| 574–626 | 52 | `↶ 52` `▶ 140(금빛)` `💡 52` `자동 52`, 간격 4px, 좌우 8px |
| 아래 | `safe` | 아래 안전 영역. 단추 줄 위에 8px 완충을 둔다(패드가 맨 아랫줄이라 홈 제스처 영역과 손이 겹친다) |

- 단추 줄은 4개로 줄었다(`↺` 폐지). 모든 단추 ≥ 44px.
- **320×568**: cell 43, 지도 y 76–506, 단추 줄 y 514–566, `▶ 116`. **320×460**: cell 32, 단추 줄이 y 408 쯤.
- **가로 폰 (H<520 && W>H, `opHand.size().wide`)**: 전지 줄은 윗줄 26px. 지도는 가운데이고 `cell = floor((H−34)/10)`(640×330 → 29). 왼쪽 열에 `✕ ↶`, 오른쪽 열에 `▶ 💡 자동`과 슬롯 3칸. 칸 진입이 "반 칸 이상 밀기"라 29~32px 에서도 된다.
- **PC**: `cell ≤ 56`, 가운데 정렬, 마우스 드래그. 키보드: `←↑↓→`/`WASD` = 꼬리에서 한 칸(`extend` 호출), `Backspace` = `↶`(누르고 있으면 반복), `Enter` = `▶`, `A` = 자동, `H` = 💡, `Esc` = 닫기, `Tab` 으로 단추 순회.

**닫기·다시 하기**
- 닫기 `✕`(왼쪽 위, 가로에서는 왼쪽 열).
- 결과 뒤 아래 줄이 `↻ 다시`(같은 판) · `다음 판`(다음 슬롯, 모두 끝났으면 연습) · `✕` 로 바뀐다.
- 3슬롯을 다 마친 뒤에는 결과 줄에 "N시간 뒤 새 판" 한 줄이 뜬다.
- 판이 정산될 때마다 `opts.onDone(summary)`(7.5절)를 부른다.

**그림**: 지형은 매 프레임 직접 그린다(오프스크린 캐시를 만들지 않는다. 화면 밖 캔버스 캐시가 사라지는 사고를 피하려는 것이다). 70칸 fillRect 라 부담이 없다.

### C8. 손맛

화면 전체는 흔들지 않는다. 모든 튕김은 요소 하나의 scale·회전이고 `ui.calm` 이면 꺼진다.

| 순간 | 피드백 |
|---|---|
| 한 칸 그음 | 선 끝이 0.1초 밝아짐, `opHSweep` 짧은 소리 + 햅틱 4ms |
| 표본 닿음 | 표본 스프라이트 `pop(1.25)`, `crys` 입자 8개, 표본 칸이 차며 `pop`, `opHPick(n)` 오름음계(1·2·3번째) |
| 막힌 칸 | 칸 테두리 빨강 번쩍 + 꼬리 `wiggle` + `opHThud` |
| 예산 초과 시도 | 전지 줄 `wiggle` + `opHFail` |
| 집 도달 불가(빨강 전환) | 선이 빨강으로 바뀌며 `▶` 자물쇠, 한 번만 `opHFail`, `↶` 맥박 |
| 지울 때 | 꼬리 칸이 작게 오그라들며 `opHSweep` 낮은 음 |
| 손을 뗌 | 선이 0.12초 안착(굵기 줄었다 퍼짐). 표본 3개 + 귀환 가능이면 `▶` 가 금빛 맥박 |
| ▶ | 패드에서 탐사차 `scale 0→1.15→1`, `rvMotor` 시동음, 머리등 켜짐 |
| 걸음마다 | 포물선 껑충(`hopPx`), 착지 때 `scaleY .85` 90ms 찌그러짐 + 바퀴에서 `dust` 입자 2~3개 |
| 거친 땅 | 차체 ±4° 좌우 기우뚱 + 둔한 `rvTick`, 먼지 5개 |
| 표본 줍기 | 0.28초 정지, `rvr_p`(팔 뻗은 자세)로 바뀌고 `rvArm` 서보음, 표본이 호를 그리며 위쪽 칸으로 날아감, `opHPick(n)` |
| 전지 줄 | 재생과 함께 칸이 줄어든다(실제 걷는 비용과 동기) |
| 집 도착 | 차체 `pop`, 남은 전지 칸이 하나씩 `opHSnap` 으로 반짝 |
| ★3 도착 | **140ms 얼음 정지**(스프라이트·입자만) + 고리 `ring` 입자 + 별 3개 `pop` 0.2초 간격 + `opHDing` |
| 보상 칩 | 지도 위로 올라와 아이콘+숫자가 윗 칸으로 날아가며 `coin` 입자 |

- `rvMotor`·`rvTick`·`rvArm` 은 새 소리다. **`55-oprover.js` 안에서** `SZF.audio.add` 로 등록한다(48·47 의 `SND` 는 건드리지 않는다). 등록이 실패하면 기존 `opHSweep`·`opHThud`·`opHSnap` 으로 대신한다.
- 숨은 탭에서는 재생이 멈춘다. 시계는 `dt = min(now−last, 50ms)` 로 누적한다. 돌아오면 이어서 재생하고 결과는 이미 저장돼 있다.
- 저중력 곳(g<0.3)은 호 꼭대기에서 잠깐 머물고, 고중력 곳(g≥3)은 낮게 종종걸음이다. 곳마다 걸음 느낌이 다르다.

### C9. 자동 모드 / 실패 도움 사다리

실패해서 빼앗기는 것은 없다(별이 적을 뿐). 도움은 이렇게 올라간다.

1. **처음**: 연쇄 손가락 유령 + 한 줄 글(C2).
2. **긋는 동안**: 전지 줄 빨강이 "여기서 더 가면 집에 못 와"를 말하고 `↶` 가 맥박 친다.
3. **같은 슬롯에서 수동 ▶ 를 두 번 하고도 ★3 이 아니면**(`tries ≥ 2 && stars < 3`): 표본에 ①②③ 순서 번호가 자동으로 뜬다(`bestOrder`). 이때부터는 키트 자격이 없으므로 도움이 공짜가 된다.
4. **💡 단추**: 누르면 ①②③ 순서 번호를 보이고 다시 누르면 끈다. **최적 길 자체를 그려 주는 단계는 없다.** 하루 사용 제한 없음, 별 계산에는 영향 없음. 키트는 위 `tries < 2` 규칙으로만 묶는다.
5. **자동 단추**: `autoRoute` 를 같은 재생으로 달린다. 보상은 반(C6), 별·키트·dat 은 없다. 자동 뒤 손으로 더 잘하면 차액만 받는다. 자동 실행도 `done` 을 세워 다음 슬롯을 연다(막힌 사람이 다음 판으로 넘어가게).

`autoRoute`: 패드에서 시작해 `cur` 에서 아직 안 먹은 표본 중 `dist` 가 가장 가까운 것을 고른다(동률은 낮은 표본 번호). `used + d(cur, s) + d(s, 패드) ≤ B` 일 때만 간다. 더 갈 곳이 없으면 `home()` 으로 귀환한다. 표본을 1개도 못 먹는 판이 없다는 것은 시험이 막는다(`B = opt + slack ≥` 어느 한 표본 왕복).

### C10. 그림

**아틀라스 변경**: 4.4절의 8×5 격자 확정에 따라 **인덱스 4번 줄**을 쓴다(1× 64px, @2× 128px). 소유자 D 가 `frontier_outpost.py` 의 새 줄에서 굽고 `OP_V` 지문과 `python scripts/frontier/outpost_atlas.py` 를 다시 돌린다. 모두 **같은 3/4 위에서 본 장난감 화풍**, 바닥 접지 그림자 포함, 칸 안 여백 10%이다.

| 이름 | 위치 | 크기 | 모습 | 각도 |
|---|---|---|---|---|
| `rvr_s` | (1,4) | 1×1 | 탐사차 옆면(왼쪽 보기. 오른쪽은 `scaleX(-1)`): 네모 몸통, 6바퀴, 작은 패널, 안테나, 전조등 한 개 | 3/4 옆 |
| `rvr_p` | (2,4) | 1×1 | 옆면 + 접이 팔이 앞으로 뻗어 집게로 줍는 자세 | 3/4 옆 |
| `smp_rock` | (3,4) | 1×1 | 청회색 결정 암석 한 덩이 | 3/4 위 |
| `smp_ice` | (4,4) | 1×1 | 청록 얼음 덩어리 + 하이라이트 | 3/4 위 |
| `smp_chip` | (5,4) | 1×1 | 반쯤 묻힌 금색 옛 기록판(점·홈 무늬) | 3/4 위 |
| (예비) | (6..7,4) | | 비워 둔다(다른 놀이가 쓸 수 있다) | |

- (0,4)는 지층의 `gem` 이 쓴다. R 은 **코드 폴백**(탐사차 = 둥근 사각형 + 바퀴 6, 표본 = 색 도형)으로 먼저 끝까지 만들고 그림이 오면 칸 이름만 바꾼다.
- 기존 칸 재사용: `rover`(5,2)는 정면(위·아래로 갈 때, 위로 갈 때는 뒷전조등 점을 캔버스로 덧그려 구분). `bcn`(3,2)에 캔버스 쉐브론 + 맥박 링을 덧그려 충전 패드로 쓴다. 능선은 `rock`.
- **`rock2` 주의**: 현재 `OP_CELLS` 에서 `rock2` 와 `crate` 가 같은 (6,2) 칸을 가리킨다. 소유자 D 가 아틀라스를 눈으로 확인해서 `rock2` 그림이 상자라면 능선은 `rock` 하나만 쓰고 칸 해시로 좌우 반전·밝기만 달리한다.
- 초안의 `rvr_u`(뒷면)와 `rvbase`(전용 패드)는 폐지했다. `rvr_p`(팔 뻗은 자세)는 줍는 순간의 캐릭터성이라 남긴다.
- `OP_ANCHORS`: `rvr_s:{ant:[0.5,0.15]}`(안테나 끝 깜박임 점).

**캔버스로 그리는 것**: 땅 칸(팔레트 `pal.g/r` + 칸 번호 해시로 고정 자갈 점), 구덩이, 비용 숫자 `2`, 긋는 선(굵기 칸의 .28, 글로우, 진행 방향 쉐브론 점), 귀환 점선, 머리등 원뿔과 어두운 곳의 비네팅(정보는 가리지 않는다), 바퀴 자국(0.8초 사라짐), 꼬리 마커, 먼지·입자(`mkFx`), 패드 쉐브론·링. 전지 줄은 DOM `<span>`.

### C11. 번역 키 표

(ja zh es pt 는 `23-outpostlang.js` 에 나중에 넣는다. 모든 키는 `55-oprover.js` 안의 `SZF.i18n.add` 로 ko·en 을 둔다.)

| 키 | ko | en |
|---|---|---|
| `op.rv.title` | 탐사차 | Rover |
| `op.rv.hint` | 길을 그려 표본을 모아요 | Draw a route to the samples |
| `op.rv.go` | 출발 | Go |
| `op.rv.auto` | 자동 | Auto |
| `op.rv.undo` | 한 칸 지우기 (길게=전부) | Undo (hold = all) |
| `op.rv.hintBtn` | 순서 | Order |
| `op.rv.slot` | {n}번째 | Run {n} |
| `op.rv.again` | 다시 | Again |
| `op.rv.next` | 다음 판 | Next |
| `op.rv.prac` | 연습 · 보상 없음 | Practice · no reward |
| `op.rv.low` | 집까지 못 가요 | Can't get home |
| `op.rv.need` | 표본을 하나 이상 | Reach a sample |
| `op.rv.arrive` | 귀환 | Home |
| `op.rv.perfect` | 최고예요 | Perfect |
| `op.rv.until` | {n}시간 뒤 새 판 | New runs in {n}h |
| `op.rv.rock` | 암석 | Rock |
| `op.rv.ice` | 얼음 | Ice |
| `op.rv.chip` | 옛 기록판 | Old data plate |
| `op.rv.cost` | 비용 {n} | Cost {n} |
| `op.rv.w.stale` | 새 하루가 시작됐어요 | A new day began |
| `op.rv.w.locked` | 앞 판을 먼저 | Do the previous run first |
| `op.rv.w.over` | 전지가 모자라요 | Battery too low |
| `op.rv.w.bad` | 길이 맞지 않아요 | That route is invalid |
| `op.rv.w.none` | 표본을 하나 이상 | Reach a sample |

(초안의 `op.ui.rover`·`op.why.{stale,locked,over,bad,none}` 는 기존 `op.ui.*`·`op.why.*` 와 겹쳐 `op.rv.w.*` 로 옮겼다. 거부 토스트는 `H.deny` 가 아니라 이 키로 `ui.toast` 를 직접 부른다.)

### C12. node 시험 (`scripts/frontier/outpost-rover.test.mjs`, DOM 없이 `SZFO.rover` 만)

1. **결정성**: 같은 `(day,k,sec,bright,first)` 로 두 번 `make` 하면 `JSON.stringify` 가 같다. 다른 `k`·`day`·`sec` 는 다르다. 사이트 id 를 바꿔도 같다(같은 sec·밝기 반).
2. **판 유효성(17곳 × 2000 씨앗 × 밝음/어둠)**: 표본 3개가 패드에서 도달 가능·서로 맨해튼 ≥3·패드와 이웃 3칸이 평지, `B ≤ 31`(첫 판 ≤ 26), `opt ≤ 28`, 막힌 표본 없음, 폴백(`fb=2`) 비율 < 0.5%.
3. **solve 정확성**: 독립 구현의 전수 탐색(재방문 허용 걷기 BFS/Dijkstra 조합)이 `opt` 와 같다(작은 판 500개).
4. **extend 표**: C3 표의 모든 행. 무작위 드래그 1만 번에서 불법 길이 한 번도 안 나온다. 표본 꼬리에서 `erase` 가 아닌 `turn` 이 나온다. 빈 길에서 `route[0]` 은 지워지지 않는다.
5. **judge**: 별 문턱 정확(`opt+1` 경계), 귀환 자동 이음, 총비용 `B` 초과면 `over`, 표본 0개면 `none`, 변조(점프·막힌 칸·길이 65·정수 아님·시작이 패드 아님)는 `bad`.
6. **pay**: 성분별 차액, 같은 결과를 두 번 `go` 하면 두 번째 지불 0, 자동 뒤 수동 차액, kit·dat 하루 1(세 슬롯 합), `tries ≥ 2` 이후 ★3 은 kit 0, **하루 키트 문이 막히면 kit 0 + 합금 12**, 슬롯별 최대 ≤ C6 표(`RV` 정수값과 일치).
7. **effDay·날 경계**: `rv_d > dn+1`(묶임 → `dn+1`, 슬롯 기록 유지), `rv_d = dn+1`(하루 이내 되돌림), 정상 진행, 자정 경계(UTC 23:59:59.999 → 00:00). **이틀 앞 상태 후 되돌려도 슬롯 기록이 사라지지 않고 최대 하루만 묶인다**(감독 변경). 날이 정말 바뀌면(`rv_d < day`) `go` 가 `rv_0..2` 를 0 으로 만든다.
8. **pack/unpack**: 24비트 왕복 일치, `done` 비트, 범위 밖 값은 슬롯 0 처리, `sanitize` 후 `rv_d rv_f rv_0 rv_1 rv_2` 보존, 다른 개척지 쓰기 경로가 이 필드를 안 지운다.
9. **ops 통합(가짜 저장)**: `go` 성공/재시도/두 탭 경쟁/날 넘김 `stale`/잠금 슬롯/자동 지불 0 이어도 다음 슬롯이 열림/물·식량 상한 자름/`bs.kit` 상한 6/`prp` 가 `res` 에 들어감/바뀐 게 없을 때 저장 안 씀/`tries` 3 에서 멈춤.
10. **난이도 시뮬(잡음 모델 포함)**: sec 1~5 × 밝음에서 판 2000개씩, "최근접 + 최단로" 사람 모델. 허용 범위는 아래다. 벗어나면 `RV` 의 `rough`·`slack` 만 조정한다.

    | p | ★2↑ 허용 | ★3 허용 |
    |---|---|---|
    | 0 | 70~82% | 22~30% |
    | 0.2 | 50~62% | 14~22% |
    | 0.4 | 33~42% | 6~13% |

    ★2↑ 가 p=0.2 에서 40% 아래로 가면 `slack` +1 이다.
11. **번역**: 모든 `op.rv.*` 키(`op.rv.w.*` 포함)가 ko·en 에 있고 자리표시자 `{n}` 이 같다(23 의 4개 언어는 `outpost.test.mjs` 가 이어서 막는다).
12. **DOM 없음**: `globalThis.document` 없이 `require` 해도 `SZFO.rover` 가 동작한다. `Math.random`·`Date` 호출 0건(소스 grep).
13. **호출 비용**: `make`+`solve` 평균 ≤ 1ms(밝음/어둠 sec5), 최악 ≤ 5ms.
14. **card-shape**: `rover.card()` 가 7.2절 모양이고 `view`·`card` 는 저장을 쓰지 않는다. `fresh` 는 슬롯 0 이 done 이 아닐 때만.

### C13. 진짜 입력 검사 대본 개요 (`scripts/frontier/outpost-rover.steps.mjs`, 11번 묶음, `ONLY=11.1`…)

모든 조작은 `shot.mjs` 의 진짜 터치·마우스·키로 한다(엔진 함수 직접 호출 금지). 판의 정답 칸은 페이지에서 `SZFO.rover.solve(board).walk` 를 읽어 좌표로만 쓴다. 진입은 **작전판 카드**.

1. **폰 360×640, m01, 개척지 첫 열림 (11.1)** → 작전판 → 탐사차 카드 터치 → **시작 1.5초 안에** 연쇄 유령·표본 3개·전지 줄·`▶`(비활성)이 보이고 글자는 한 줄뿐(DOM 텍스트 길이)이다. 단추 4개가 모두 ≥44px 이다.
2. **한 표본만 줍고 ▶ (11.2)**: `▶` 가 켜졌지만 금빛 맥박이 없는지 확인한다. 3개를 다 주운 뒤 맥박이 시작되는지 본다.
3. 터치 드래그로 패드→표본까지 긋기 (11.3) → 전지 줄이 청록→호박→(일부러 우회로 더 가면)빨강으로 바뀌고 `▶` 가 잠기는지, `↶` 로 되돌려 다시 청록이 되는지. `↶` 길게 누르기가 전부 지우는지. 지우려고 하지 않은 손 떨림(꼬리 근처 ±0.3칸)에서 칸이 안 지워지는지.
4. 정답 길을 한 번에 긋고 `▶` (11.4) → 재생이 ≤ 10초에 끝나는지, 결과 별·보상 칩, 저장의 `res` 증가량이 `pay` 와 같은지.
5. **새로고침 (11.5)** → 다시 열면 슬롯 1번 칩에 ★ 가 보이고, 같은 길로 다시 ▶ 해도 지불 0(`same`).
6. 일부러 최근접 순서(★3 이 아닌 길)로 두 번 (11.6) → 세 번째에서 ①②③ 순서 번호가 자동으로 뜨는지. 💡 로 순서 번호를 켰다 끄는지(최적 길 선은 안 그려지는지). 세 번째 ▶ 에서 ★3 을 받아도 키트가 안 나오는지.
7. `자동` (11.7) → 보상이 반이고 별이 안 오르는지, 슬롯 2번이 열리는지.
8. `SZF._setNow(+1일)` (11.8) → 새 판·슬롯 리셋 / `SZF._setNow(−1일)` 한 번 → 판 그대로 / `SZF._setNow(+2일)` 후 한 판, 이어서 `−2일` → **슬롯 기록이 지켜지고 최대 하루만 묶이는지**(`rv_d == 오늘+1`).
9. **뷰포트 320×568, 320×460, 360×560, 가로 640×330 (11.9)**: 모든 단추가 뷰포트 안·≥44px, 지도 안 잘림, 하단 안전 영역 완충. 가로 640×330 에서 한 판 완주.
10. **PC 데스크톱 (11.10)**: 마우스 드래그로 한 판, 키보드(방향키로 긋기, `Backspace`, `Enter`, `Esc`) 한 판.
11. **먼 곳 m23 (11.11)**(어두운 세계): 머리등 원뿔이 보이고 숫자 `2` 가 읽히는지. 가장 쉬운 m01 과 어려운 m23 의 별 분포 스냅샷을 비교한다.
12. 17곳 전수 (11.12)(입력 없이): 각 곳에서 오늘 3슬롯을 `make`→`solve` 로 검증 한도를 넘는 판이 없는지.
13. 재생 도중 탭을 숨겼다 돌아오면 재생이 이어지고 결과가 이중 지급되지 않는지(숨김 에뮬레이션) (11.13). 재생 도중 새로고침하면 다시 열 때 방금 결과 칩이 한 번만 뜨는지.

### C14. 위험과 남긴 것

**위험**
- **아틀라스는 세 놀이가 같이 굽는다**: 4.4절이 칸 배치를 확정했다. 이 놀이는 (1..5, 4) 5칸만 쓰고 (6..7, 4)를 비워 둔다. 한 번에 합쳐서 구우면 지문과 스크립트 실행이 한 번이면 된다(소유자 D).
- **서버 SQL 없음 = 시계 조작**: 날 키가 기기 시계라 이틀 이상 앞으로 당기면 슬롯이 새로 열린다. 코어 `claim`·개척지 `t` 와 같은 노출이고 하루 상한이 작아서(C6) 감수한다. 되돌렸을 때는 `clampDay` 가 최대 하루만 묶는다.
- **저장 병합**: `bs` 는 이긴 저장이 통째로 간다. 다른 기기의 오래된 저장이 이기면 `rv_*` 가 되돌려져 보상을 한 번 더 받을 수 있다(코어 `claim` 과 같은 노출).
- **난이도 수치는 프로토타입 측정**: 구현에서 `make` 의 난수 호출 순서가 달라지면 분포가 변한다. 시험 10번이 막는다.
- **`put` 에 `prp` 분기**는 F 가 37 에 넣는다(`_play.put`). R 은 `res.prp` 가 오르는지 시험 9 로 확인한다.
- **키트 자격이 `tries < 2` 로 묶여 있다**: 새로고침이나 실수로 ▶ 를 두 번 누른 사람은 그날 키트를 못 받는다. 보상이 작아서(하루 키트 ≤ 1, 공용) 감수한다. 부담스러우면 `tries` 한도를 3 으로 올린다(한 숫자).
- 어두운 곳의 ★3 이 너무 어렵게 느껴지면 `RV[sec].slack` 을 올리거나 ★3 문턱을 `opt+2` 로 올린다.

**남긴 것(이번 조각 밖)**
- "다음 표본까지 N" 같은 구간 거리 표시(지금은 집까지 `reserve` 만 보인다).
- 탐사차 업그레이드(바퀴 → 예산 +2)와 탐사차고 건물(분석실·탐사차고 모듈과 이어짐).
- 표본이 개척지 모듈(제련로·분해기) 산출에 이어지는 흐름.
- 길 공유(`day`·`k` 와 길 문자열을 짧은 코드로).
- 낮밤(OUTPOST.md §2.6)에 따라 움직이는 그늘 판(그늘 칸은 폐지했고, 돌아오려면 비용·시야에 다른 의미가 있어야 한다).
- ja·zh·es·pt 번역(`23-outpostlang.js`).

**파일 (R 소유)**: `scripts/frontier/src/38-oprover-logic.js`(`RV` 표 + `SZFO.rover` + `SZF.outpostOps.rover`), `55-oprover.js/css`(새), `scripts/frontier/outpost-rover.test.mjs`(새), `outpost-rover.steps.mjs`(새). 36·37·45·46·22 와 아틀라스는 R 이 쓰지 않는다. 프로토타입: `C:\Users\coolk\AppData\Local\Temp\claude\s\202266113123\scratchpad\rv.js`.

**받아들이지 않은 지적**
- **B1 의 "자동이 rock 또는 ice 를 하나 이상 줍는 것을 따로 보장"**: `done` 비트가 슬롯을 열어 주므로 불필요하다. 시험 3·9번이 `autoRoute` 의 표본 ≥1 과 "자동 지불 0 이어도 슬롯이 열림"을 막는다.
- **S2 수정 3(★3 보상을 키트 대신 aly 소량으로 낮추는 대안)**: 수정 1·2(💡 순서 한 단계 + 키트 `tries<2` 제한)를 채택했으므로 필요 없다.
- **N2 의 `rvr_p`(팔 뻗은 자세) 삭제**: 줍는 순간이 이 놀이의 캐릭터 포인트(감독 결정 7)라 남겼다. `rvr_u`(뒷면)와 `rvbase`(패드)는 받아들여 뺐다.
- **N3 의 별도 "건너뛰기" 단추**: 단추 수를 늘리지 않고 "재생 중 지도를 두 번 누르면 끝으로 건너뜀"으로 대신했다(재생 길이는 `clamp(6/n, .15, .25)` 로 줄였다).
- **S1 의 보조 표시 "다음 표본까지 숫자"**: 다음 조각으로 미뤘다(C14).

---

## 9. 감독이 남기는 위험

1. **세 놀이가 모두 20~45초라는 지시 5번을 못 지킬 수 있다.** 지층 토요일은 몇 분, 포드는 1대가 14~21초(방문 1~3대로 맞춤). 사람 시험 전엔 확정할 수 없다. 조절 손잡이는 `DAILY` 표(`k`·`lv`), `POD`(`D`·`ga`), `RV`(`slack`)뿐이다.
2. **320px 작업 바**(1.2절): 수확·작전판이 모두 보이는 최악에서 collect 가 76px. 압축 CSS 가 실제로 읽히는지 12.2 에서 잰다. 안 되면 키트 칩을 시트로 옮긴다.
3. **아틀라스 14칸을 한 사람(D)이 굽는다.** Blender 작업이 길어질 수 있다. 화면은 코드 폴백으로 먼저 끝까지 만들고(P·R·D) 그림이 오면 이름만 바꾸는 순서라 일정이 막히지 않는다.
4. **`38-*-logic.js` 세 파일이 `SZF.outpostOps._play` 에 의존**한다. F 가 37 을 늦게 올리면 세 사람이 스텁으로 시험을 돌려야 한다. F 는 기초(36·37)부터 하고 작전판은 그 뒤에 한다.
5. **보상 합계는 Lv1 에서 35%**(3.3절). 너무 크다는 느낌이면 `bonus`·`RV.aly`·`POD.eco` 만 낮춘다. 하루 자료 4·키트 1 은 올리지 않는다.
6. **작전판 장식 신호**(비콘·주차된 탐사차)와 live line 신호는 2순위/보류다. 운영자 결정이 필요하면 1.7절의 규칙을 보고 정한다.
7. ~~번역 ja·zh·es·pt 는 이번 범위 밖~~ → 여섯 언어 전부 넣었다(10절).
8. 이 문서를 만든 감독은 파일을 이 문서 하나만 썼고 시험·빌드·배포는 하지 않았다. 수치는 `node -e` 산수로만 확인했다.

---

## 10. 지은 것이 이 설계와 다른 곳 (2026-12-12 구현·검수 뒤 — 코드가 진짜고 위 절들의 옛 숫자는 여기 것으로 읽는다)

| 무엇 | 설계 | 지은 것 | 왜 |
|---|---|---|---|
| 작전판 단추가 보이는 때 | 튜토리얼 비트 1024 뒤 | **비트 16(첫 씨앗) 뒤** 조용히, 맥박은 1024 뒤 한 번 | 1.6절(운영 감독). 장식 신호(비콘·주차된 탐사차)도 1024 뒤에만 |
| 작업 바 압축 | ≤359px 만 | 작전판 단추가 있으면 **≤419px** 도 압축(`.szf-op.bd-on`) | 360~380px 에서 수령 단추가 눌렸다. 그 폭에서는 수령 단추가 가장 큰 자원 하나만 보인다 |
| 작전판 카드 그림 | 선 아이콘 | **아틀라스 그림**(`gem`·`podS`·`rvr_s`), 못 받으면 선 아이콘 `vein`·`pod`·`rover` | 옛 `pod` 선 아이콘이 낙하산이었다(공기 없음 규칙) — 46 의 ICON 에 다리 달린 캡슐·바퀴 탐사차를 새로 둠 |
| 번역 | ko·en 만 | **여섯 언어**(`23-outpostlang.js` 232키) | `outpost.test.mjs` 가 53~56 의 키도 막는다 |
| `_play.put` | 물·식량이 없으면 base 를 안 씀 | **항상 정산된 base 를 쓴다** | 놀이 거래가 `bs.fk` 만 저장하고 첫 전기분해기 선물(acc.prp)을 잃던 버그 |
| 지층 요일표 | 월 5×6 | **월 6×6**, 표에 `luck`·`minUnk` 추가, `g2` 수 1·목 1·토 2 | 눈감고 찍는 봇이 별 3을 35%까지 받았다. 지금 봇 별 3 ≤ 3% |
| 지층 `isDeduced` | 반대값 가정 → 전파 모순 | **지금 상태에서 규칙 한 번으로 확정되는 칸만**(R2 줄·R3 용량·lv3 의 한 칸 가정) | 옛 정의는 풀리는 판의 모든 칸이 참이라 추측이 0 이 됐다 |
| 지층 생성 실패 | throw | 씨앗 다시 섞기 6번 → 구운 판(크기별) → 절대 throw 안 함. relax 1 에서도 찍기 거름 유지 | 2300판에 한 번꼴로 거름이 빠졌다 |
| 지층 시계 규칙 | 31일 넘게 앞선 `dyd` → 마스크·연속 지움 | **`dyd` 를 오늘+30 으로 당기고 마스크를 민다**(`norm`). 연속 유지, 오늘은 잠기지 않음, **어제(유예)는 닫힘**(비트 31) | 지우면 같은 날을 몇 번이고, 막으면 정직한 사람이 몇 달 잠긴다. 31일 안의 앞당김은 얻는 것 없음. 32일 넘게 오가면 한 번에 '먼 날 한 판 + 오늘 한 판' = 시계를 한 번 옮길 때 한 판(하루씩 앞당기는 길과 같은 빠르기 — 받아들인 한계). 어제까지 열면 그보다 빨라져서 닫았다 |
| 지층 결과 | 이틀 넘은 판 = "이미 받았어요" | "새 지층이 나왔어요" + 오늘 판 단추. 연습 결과는 공유 없음. 카드가 뜨기 전에 닫으면 받은 것을 토스트로 | |
| 지층 짧은 화면 | 칸 ≥44px 고정 | 높이가 모자라면 압축(규칙 줄 숨김) → 그래도 안 되면 판만 세로로 스크롤 | 360×520·320×480 에서 아래 단추가 잘렸다 |
| 지층 일곱째 보상 | 연속 7일 | **받은 판 누적(`dyn`)이 7의 배수**일 때 키트, 문이 닫혀 있으면 합금 +20(연속과 무관 — 며칠 쉬어도 7번째·14번째 판에 온다) | |
| 포드 첫 비행 | 연습(보상 없음) | 유령 시연이 붙는 안내 비행 — **쿵하면 한 대로 세지 않고 다시**, 제대로 내리면 그대로 첫 한 대로 보상 | 처음부터 한 대를 날리지 않게 |
| 하루 횟수 3 | 표에서 | 포드 `eco.dayMax`·탐사차 슬롯 3 은 `55`·`56` 화면에도 글자로 있다 | 바꾸려면 같이 고친다 |
| 포드 '키트 대신 합금 15' | 완벽인데 키트를 못 받으면 매번 | **키트 차례(3일 간격)가 왔는데 문이 닫혔을 때만**, 그리고 차례를 쓴다(`pod_kd`) → 3일에 한 번 | 하루 +45 가 새던 길 |
| 포드 물·식량 짐 | 창고가 가득이면 0 | 물·식량 둘 다 한 방울도 못 받으면 **합금 상자로 바뀐다**(`cargoFor` — 보기·착지 같은 함수) | 하루 3대 중 한 대를 헛되이 쓰게 됐다 |
| 포드 도우미 3단 신호 | 완벽 신호 그대로 | 금빛·초록 신호를 내지 않는다(등급이 부드러움에서 멈추므로) | |
| 포드 첫 비행 안내 | 손가락이 누르는 모습 | **반투명 유령 포드가 실제로 떨어지고 점선에서 분사해 내려앉는다**(자동 조종 시뮬, 손가락이 같은 박자) | "누르기"만 보이면 천장에서 연료만 태운다 |
| 포드 보상 실패 | 완벽! 만 뜸 | `op.pd.noRw`("보상을 받지 못했어요") | 새 키 1개 |
| 탐사차 '키트 또는 합금 12' | 슬롯마다 | **하루 한 번**(세 슬롯 통틀어). 합금을 받은 슬롯은 나중에 키트를 또 못 받는다. 판정은 슬롯 합금 > 가장 큰 표본 값(구역 무관) | 하루 +36 이 새던 길 |
| 탐사차 조작 | ↶·▶·💡·자동, 자동 키 A | 자동 키 **Z**(A 는 왼쪽 이동), 결과는 지도 위 띠 | |
| 탐사차 시드·시계 | C5 는 `rv_d !== day` 면 슬롯 지움 | `rv_d < day` 일 때만 지움(앞선 시계는 당김) | 2.4절과 맞춤 |
| 하루 자료 상한 | 4 | 4 — 어제 지층까지 받은 날은 5 | 어제 판은 그날 못 받은 것이라 길게 보면 하루 1 |
| 긴 언어의 글자(320px) | 따로 정하지 않음 | 포드 결과의 두 단추는 한 줄에 안 들어가면 **둘째가 아래로 내려간다**(`.pd-rrow` 줄바꿈), 작전판 카드 이름은 **말줄임 대신 두 줄**, es·pt 의 '자동 풀이'·'다음 포드'는 짧은 낱말(`Auto`·`Siguiente`·`Próxima`), 지층 튜토리얼 제목은 **점 줄 위에 따로 한 줄**(13px, 320px 은 12px · es `Primer estrato` · pt `Primeiro estrato`) | 스페인어 320px 에서 '연습' 단추가 카드 밖으로 나가고 카드 이름이 잘렸다. `outpost-board.steps.mjs` 12.10~12.15 가 말줄임표도 실패로 센다 |
| 날짜 상한 | 정하지 않음 | `SZFO.play.dayOf` 는 **1,000,000일(서기 4707년쯤)을 넘는 시계에 -1** 을 돌려준다 → 세 놀이 모두 '날짜 없음'으로 닫힌다 | 저장 정리(`sanitize`)가 날짜 키를 1e6 에서 깎는다. 그보다 큰 날을 저장하면 다시 읽을 때 깎여 '오늘'과 달라지고, 같은 날 보상을 또 받을 수 있었다 |
| 수확 쓸기의 시작 칸 | (개척지 1조각) 빈 칸에서만 | **바위 칸에서 시작해도** 쓸기가 된다(누르고 떼기만 하면 예전처럼 바위 두드리기) | 바위 자리는 거점마다 달라 온실 옆이 바위면 쓸기가 아무 일도 하지 않았다 |
| 받아들인 한계 | | 지층은 진행을 저장하지 않아 새로고침하면 추측 0 으로 다시 풀 수 있다(별 8→16 차이). 시계를 앞당겨 받는 길은 코어 수령과 같다. 서버가 없어 화면이 보낸 결과를 믿는다 | A14 |

**시험** — `node --test scripts/frontier/outpost-play.test.mjs outpost-daily.test.mjs outpost-pod.test.mjs outpost-rover.test.mjs`(한 파일씩) · 포드 균형 `node scripts/frontier/outpost-pod-sim.mjs` · 진짜 입력 `ONLY=<번호> node scripts/frontier/shot.mjs scripts/frontier/outpost-<board|daily|pod|rover>.steps.mjs`(작전판 12.1~12.15 — 12.10~12.15 는 언어별 320px 글자 넘침 · 지층 9.1~9.15(묶음: 9.2~9.5 / 9.6~9.7 / 9.9~9.10 / 9.12+9.14) · 포드 10.1~10.8 · 탐사차 11.1~11.15, 한 번에 한 번호. 없는 번호를 주면 실패한다). 탐사차 11.15(두 손가락)는 합성 이벤트다. 처음 온 사람이 첫 씨앗을 심는 순간 작전판 단추가 나타나는 것은 기존 `outpost.steps.mjs` 1번이 본다.

**아직 안 한 것** — 실제 폰(소리·진동·통화 뒤 복귀), 요일별 지층 풀이 시간(사람), 포드 연습 유령의 느린 화면(calm) 모습.
