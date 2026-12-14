# 은하 개척 — 화면 명세 (2차 구현 담당용)

`DESIGN.md` 가 규칙의 원천이고, 이 문서는 **화면을 누가 어떻게 만드는가**만 정한다.
4개 모듈이 동시에 쓰이므로 아래 경계와 API 를 그대로 지킨다. 모자라면 자기 모듈 안에서 해결하고, 남의 파일은 고치지 않는다.

## 0. 품질 기준 (감독 검수 기준 — 여기 못 미치면 다시 만든다)

- 처음 온 사람이 **읽지 않고** 무엇을 누를지 안다. 한 화면에 주 버튼 1개, 맥박(`.szf-pulse`)도 1개.
- **그림이 주인공.** 천체 배경(`/assets/tetris/stage/sNNN.webp`, 600×1200)과 축소판을 크게 쓴다. UI 는 얇은 유리(`.szf-glass`).
- 글자: 한 화면 한글 60자 이하. 숫자·아이콘 우선. 문장은 인물(증인·보라·테오·연합 대표)의 말 한 줄, 기록 보관소 본문뿐.
- 손맛: 모든 탭에 즉각 반응(누름 축소·소리 `SZF.audio.sfx`). 보상은 숫자가 올라가고(`ui.tween`) 날아간다(`ui.fly`).
- 화면 전체 흔들림 금지. 번쩍임 알파 ≤ .12. `prefers-reduced-motion`·`.szf.calm` 에서는 연출을 건너뛴다(이미 CSS 가 애니메이션을 0 으로 만든다 — JS 연출도 `ui.calm` 이면 즉시 끝낼 것).
- 폰 세로 360×640 ~ 430×932 기준. 가로 넘침 0, 터치 44px 이상. PC 는 가운데 520px 기둥(뼈대가 처리).
- 콘솔 오류 0. 저장이 비어 있어도, 저장소가 막혀도, 이미지가 안 와도 화면이 선다(두 색 그라디언트 폴백: `SZF.data.scene(id).a/.b`).
- 실존 상표·인물 금지. 이모지 금지(아이콘은 `SZF.icon`). 과금·광고 UI 없음.

## 1. 파일과 담당

| 파일 | 전역 | 맡는 것 |
|---|---|---|
| `src/00-tokens.css` `05-icons.js` `40-ui.js/.css` `90-boot.js` | `SZF.icon` `SZF.emblem` `SZF.ui` | 감독. **고치지 말 것** |
| `src/10-core.js` `20-data.js` `30-rules.js` | `SZF.save/econ/audio/ads/t/L` `SZF.data` `SZFR` | 1차 완료분. **고치지 말 것**(버그는 보고) |
| `src/41-flow.js` `41-flow.css` | `SZF.flow` `SZF.flight` | 제목 · 목적지 시트 · 출격/비행 다리 · 결과 · 섹터 도약 · 오늘의 임무 · 첫 실행 흐름 |
| `src/42-stage.js` `42-stage.css` | `SZF.stage` | 은하 지도 · 연출(fx) |
| `src/43-meta.js` `43-meta.css` | `SZF.meta` | 식민지 탭 · 거점 세우기/올리기 · 수확/보급 버튼 · 기지 탭(기술·기록 보관소·설정·저장 코드·클래식 비행) |
| `src/50-war.js` `50-war.css` | `SZF.war` | 연합전 탭 · 전쟁 방 · 혼자 하기 전선/자유 대전 |

- CSS 클래스 접두어: flow `szf-fl-` · stage `szf-st-` · meta `szf-mt-` · war `szf-wr-`. 공용 클래스(`szf-btn` `szf-chip` `szf-card` `szf-glass` `szf-stars` `szf-face` `szf-hero` `szf-sec` …)는 그대로 쓴다.
- 기본기 리셋은 `:where(.szf)` 라서 클래스 한 개짜리 규칙이 이긴다 — `!important` 를 쓰지 말 것.
- 문자열은 각 모듈이 `SZF.i18n.add({ko:{…}, en:{…}, ja:{…}, zh:{…}, es:{…}, pt:{…}})` 로 등록(ko·en 필수, 나머지는 짧게). 키 접두어 `fl.` `st.` `mt.` `wr.`.
- 언어가 바뀌면(`SZF.on('lang')`) 열린 화면을 다시 그리거나 닫는다. 저장이 바뀌면(`SZF.on('save')`) 자기 화면을 갱신한다.

## 2. 뼈대 API (`SZF.ui`, 40-ui.js — 읽어 볼 것)

```
ui.h(tag, {class, html, text, style:{}, on:{ev:fn}, press:fn, ...attrs}, ...children) → Element
ui.press(el, fn)                 탭 처리(중복 클릭 방지 + 소리 'tap'; data-quiet 속성이면 무음)
ui.hosts = {stage, view, top, float, tabs, sheets, over, fx, flight, toast}     층 순서는 40-ui.css 머리말
ui.tabs.register({id, icon, label, order, render(el)?, onShow?, onHide?, locked?() → false|'안내 문구'})
ui.tabs.show(id) / current() / rerender() / refresh() / badge(id, on)
ui.top.refresh() / ui.top.anchor('prp'|'aly'|'dat') → DOMRect / ui.top.slot (윗줄 오른쪽 작은 버튼 자리)
ui.sheet({cls, dismiss, onBack, onClose, grab, top}) → {el, body, close(result), closed:Promise}      바닥 시트
ui.screen({…같음}) → 전체 화면 층                 opts.top:true → 그 층이 떠 있는 동안 윗줄(자원)이 층 위에 보인다
ui.toast('글' | {icon, text, ms})      ui.confirm({title, text, yes, no}) → Promise<bool>
ui.tween(el, from, to, ms)             ui.stars(n | mask, size, {mask:true}) → HTML     ui.res({prp,aly,dat}, {plus, all}) → 칩 HTML
ui.face(who, expr, sizePx, {head, ring}) → Element   who: kai sena bora theo neri kesi haru ode · a-<연합>. expr: smile happy wow cheer shock hooray grin oops worry cry salute wince.
    기본 = 정사각 '가슴 위' 한 칸(늘이지 않는다). head = 머리만 확대한 동그란 교신 창(≤64px: 지도 표식·브리핑 줄), ring = 테두리(true = 인물 색, 문자열 = 그 색 — 후원 연합 색).
    그림이 아직 없으면 인물 색 고리 + 머리글자.
ui.hero(who, heightPx) → Element             큰 그림(제목·증인 등록). hero 3:4 가 있으면 그 비율, 없으면 기본 표정 1:1.
ui.pilotId() / ui.blocHex()                    지금 조종사 id / 후원 연합 색(없으면 중립 회색)
ui.fly(fromRectOrEl, {prp,aly,dat})    얻은 자원이 윗줄 칩으로 날아간다(자원은 그 전에 이미 저장돼 있어야 한다)
ui.chrome(on)                          윗줄·탭·떠 있는 버튼 보이기/감추기        ui.immersive(on)  사이트 공용 독 접기(비행·전쟁 방)
ui.route.push(fn, {can:false, onBack}) / drop(ent)      뒤로가기 한 칸(시트·화면은 자동으로 쓴다)
ui.lo (저사양)  ui.calm (모션 줄임)
```
탭 4개: `map`(뼈대가 이미 등록, order 1) · `colony`(meta, 2) · `war`(war, 3) · `base`(meta, 4). `map` 탭은 render 없이 지도를 보인다. `label` 은 i18n 키다.

사이트 공용 장치: 왼쪽 위 독(전체화면·`?`)은 허브에서 감췄다(40-ui.css). `?`(게임 소개 글)는 윗줄 오른쪽 `ui.top.help` 가 대신 열고, 전체화면은 기지 > 설정의 줄 하나(`window.LpFullscreen && LpFullscreen.toggle()`)로 둔다. 사이트 메신저 버튼은 윗줄 오른쪽(`?` 왼쪽, 36px)에 앉히고, 윗줄이 없는 화면(`ui.chrome(false)`·전체 화면 층·비행)에서는 감춘다(40-ui.css). 사용자가 끌어 옮긴 경우에만 다른 자리에 뜬다.

## 3. 모듈 사이 약속 (이 이름 그대로)

```
SZF.stage.mount(el)                         boot 가 ui.hosts.stage 로 부른다
SZF.stage.show('map'|'none')                탭이 바뀔 때 뼈대가 부른다(none = 지도 애니메이션 정지)
SZF.stage.refresh()                         저장이 바뀌면 스스로도 부르고, 남도 부를 수 있다
SZF.stage.focus(id, {smooth})               그 목적지가 화면 가운데 오게
SZF.stage.onNode(fn(id))  onGate(fn(n))     지도에서 목적지 / 섹터 문(다음 섹터 입구)을 눌렀을 때 — flow 가 받는다
SZF.stage.nodeRect(id) → DOMRect|null
SZF.stage.fx(name, opts) → Promise          'warp'{scene} 출격 워프(끝나도 덮개 유지) · 'warpOff' 덮개 걷기 · 'found'{id} · 'beam'{from,to} · 'burst'{x,y,color,n} · 'sector'{n}
SZF.flow.start()                            boot 가 부른다: 제목 화면부터
SZF.flow.openDest(id, {daily})              목적지 시트
SZF.flight.launch(id, {mercy, daily}) → Promise<{result, summary}|null>      summary = SZF.econ.applyResult(result)
SZF.flight.classic()                        location.href = '/games/dodge/?from=frontier'
SZF.meta.foundSheet(id) → Promise<bool>     거점 세우기 시트(결과 화면·목적지 시트에서 부른다)
SZF.meta.collect(fromEl?)                   수확(자원 날아가기 포함)
SZF.war.open(opts) → Promise<{won, rank, stars}|null>
```
잠금: `colony` 탭은 m01 을 깬 뒤, `war` 탭은 m03 을 깬 뒤 열린다(`SZF.econ.stars(id) > 0`). `base` 는 항상.

## 4. 화면별 명세

### 4.1 흐름 (41-flow)

**제목** `ui.screen({cls:'szf-fl-title', dismiss:false})` — 전체 화면 그림(처음 = s016 지구돋이, 돌아온 사람 = 가장 먼 열린 섹터의 장면)이 아주 천천히 움직이고(CSS, 20초 주기), 위에 로고(스페이스-Z / 은하 개척, Orbitron), 가운데 아래 증인(고른 조종사, 둥실), 맨 아래 큰 주 버튼 하나.
- 처음: `출격` → 지도 없이 곧장 m01 비행. 깬 뒤 결과 → 첫 거점(무료) → 지도.
- 돌아온 사람: `이어서` → 지도(다음 목적지로 초점). 버튼 위에 **살아 있는 것 한 줄**만: 보급 포드 n개 도착 / 거점 수확 가능 / 오늘의 임무. 없으면 아무것도 없음.
- 오른쪽 위 작은 버튼 2개: 소리, 언어. 그 밖의 글자 없음.
- 열릴 때 0.6초에 걸쳐 그림이 밝아지고 로고가 .94→1 로 선다. 구슬 3개가 차례로 켜지는 작은 장식.

**목적지 시트** `flow.openDest(id)` — 위 46%: 그 장면 그림(위쪽 기준 cover) + 왼쪽 아래 이름(Orbitron)·섹터, 오른쪽 위 닫기. 아래:
- 목표 줄: 큰 목표 아이콘(`SZF.icon(goal.t)`) + 숫자(예 `×2`, 버티기형은 `60s`) · 변주 아이콘(있으면) · 생명 칩 · 시간 칩.
- 별 조건 3줄: 별 + 조건 아이콘 + 숫자(`win` 은 체크, `hearts n` 은 하트 ≥n, `hits 0` 은 방패, …). 이미 딴 별은 금색.
- 말 한 줄(`dest.brief`) — 보라(지구 관제)의 얼굴 작게(머리 창, 보스 앞은 worry).
- 보상 칩(첫 클리어 / 다시 = 35%) · 오늘의 임무면 `×1.5` 칩 · `SZF.econ.mercySuggested(id)` 면 `회수 드론` 토글 칩(기본 켬, 3번째 별에 자물쇠).
- 주 버튼 `출격`. 이미 깼고 거점을 세울 수 있으면 보조 버튼 `거점 세우기`(→ `SZF.meta.foundSheet`). 잠긴 목적지는 자물쇠와 필요한 것 한 줄.

**출격·비행** `SZF.flight.launch` — `stage.fx('warp',{scene})`(약 1.2초) 동안 `ui.hosts.flight` 에 iframe(`/games/dodge/?mission=<id>&mv=1&from=frontier`, `allow="autoplay; fullscreen"`)을 만든다. 덮개 = 그 장면 + 둥근 진행 고리. `szf:ready` 를 받으면 `SZF.econ.contract(id,{cv, mercy, daily})` 를 `szf:start` 로 보내고 덮개를 걷는다(`stage.fx('warpOff')`). 준비 신호는 비행 페이지를 **다 받은 뒤**(그 창의 `load`)에야 온다 — 그래서 받는 동안은 60초까지, 다 받은 뒤에는 8초를 기다리고(`SZF.flight._t` = `{load, after, hint}`), 넘기면 오류 창(다시 / 돌아가기 — 미션은 소모되지 않는다). 5초가 넘도록 준비가 안 되면 고리 아래에 '불러오는 중' 한 줄과 뒤로 단추(`.szf-fl-wait`)가 뜬다 — 빠른 회선에서는 한 번도 안 보인다. 받는 동안에는 장면 덮개도 붙든다(`stage.fx('warp',{scene,dur,hold})` — `hold` 가 없으면 덮개는 20초 안전장치에 걷힌다). 옛 방식(창을 만든 때부터 8초)은 느린 회선에서 받는 도중에 닫혔다(2026-12-15). 검사 `flight-wait.steps.mjs`(16.x).
- 비행 중: `ui.chrome(false)`, `ui.immersive(true)`, 뒤로가기 = `szf:pause` + 일시정지 시트(`계속` / `포기` → `szf:abort`). 탭이 숨겨지면 엔진이 스스로 멈춘다.
- `szf:result`(같은 출처·`e.source === iframe.contentWindow` 만 인정)를 받으면 `SZF.econ.applyResult(result)` → iframe 제거 → 결과 화면. 메시지를 못 받고 iframe 이 죽으면 `SZF.econ.claimPending()` 을 본다.
- 첫 출격 때 `window.LpTrack && LpTrack('game_start',{gameId:'frontier'})` 한 번.

**결과** `ui.screen({cls:'szf-fl-result', top:true, dismiss:false})` — 배경 = 그 장면(비행 끝과 이어지게). 순서(전부 탭으로 건너뛸 수 있다):
1. 조종사(증인) 표정(승: hooray/grin/cheer 중 · 실패: oops/wince — 실패 제목은 `캡슐 회수 완료`, 벌 없음) + 말 한 줄(첫 클리어면 `dest.win`, 아니면 `SZF.data.STORY` 의 반응).
2. 별 3개가 하나씩 켜진다(sfx `star1..3`, `stage.fx('burst')`). 새로 딴 별만 튀고 이미 딴 별은 조용히 금색.
3. 보상 칩 숫자가 올라가고 `ui.fly` 로 윗줄에 쌓인다. 그 뒤 `SZF.ads.slot('mission_result', …)`.
4. 버튼: 승 → 주 `다음`(거점을 세울 수 있으면 먼저 `SZF.meta.foundSheet(id)`, 그다음 지도에서 다음 목적지 초점) · 보조 `다시`. 실패 → 주 `다시` · 보조 `지도`.
- 섹터 마지막 미션을 처음 깼으면 결과 뒤에 `stage.fx('sector',{n})` + 닫는 말(`SECTORS[n].close`).

**섹터 도약** `onGate(n)` — 시트: 다음 섹터 장면, 조건 칩(별 have/need · 추진제 jumpPrp · 앞 섹터 마지막 미션), 조건이 되면 주 버튼 `도약`(추진제 차감 → `stage.fx('warp')` 짧게 → 여는 말 → 지도 초점). `soon` 섹터는 `곧 열려요` 한 줄뿐.

**오늘의 임무** — `ui.hosts.float` 에 작은 칩(`SZF.econ.daily(now)`, 안 했을 때만). 누르면 그 목적지 시트(daily).

### 4.2 지도 (42-stage)

세로로 긴 여정. 아래가 지구(섹터 1), 위로 갈수록 멀다. 처음 열면 지금 갈 목적지가 화면 가운데 약간 아래에 오게.
- **섹터 띠 8개**(아래→위). 띠 하나 = 그 섹터 대표 장면 **전체 그림 한 장**(폭 100%, 비율 1:2 그대로 — 390px 폭이면 780px 높이). 띠 사이는 어둡게 이어 붙인다(그림 아래 35% 가 원래 어둡다). 그림은 보일 때만 받는다(`loading=lazy`·IntersectionObserver), 받기 전에는 두 색 그라디언트. 그림 위에 얇은 어둠(.25~.4)을 깔아 메달이 읽히게.
- 띠 머리: 섹터 이름(Orbitron, 크게, 자간 넓게) + 그 섹터 별 수 `12/18`.
- **목적지 메달**: 지름 56~60px 원, 안에 축소판(`SZF.data.thumb`). 위치 = `DEST.xy` = [가로 %, **띠 바닥에서부터의** 세로 %] — 섹터의 첫 미션(y=8)이 띠 맨 아래, 마지막(y=92)이 맨 위라 여정이 위로 올라간다. 상태: 깬 곳(금 테 + 아래 작은 별 3개) · 지금 갈 곳(청록 맥박 + 조종사 표식) · 잠김(어둡게 + 자물쇠) · 보스(붉은 테, 조금 큼) · 마지막(왕관 대신 이중 테). 이름표는 메달 아래 한 줄(11px, 그림자).
- 길: 메달을 잇는 SVG 곡선. 지나온 길은 실선(청록), 앞길은 점선(흐림).
- **거점**: 메달 오른쪽 아래에 건물 아이콘 배지 + 레벨 점. 거점끼리(깬 순서대로)는 **빔**(움직이는 점선, 금~청록)으로 잇는다 — "구슬을 꿴 그물"이 자라는 게 한눈에 보여야 한다.
- **섹터 문**: 띠와 띠 사이의 가로 관문. `SZF.econ.sectorInfo(n)` 상태별: 열림(지나간 문) · ready(맥박 + `도약` 표식) · locked(필요한 별·추진제 칩) · soon(`곧`). 누르면 `onGate(n)`.
- 잠긴 섹터 띠는 채도를 빼고 더 어둡게(그래도 그림은 보인다 — 다음에 갈 곳이 궁금해야 한다).
- 성능: 지도는 DOM+SVG 로 한 번 만들고, 저장이 바뀌면 상태 클래스만 바꾼다. 상시 애니메이션은 CSS(맥박·빔 점선)뿐. `show('none')` 이면 `animation-play-state:paused`.
- **연출 `fx`**(캔버스 한 장을 `ui.hosts.fx` 에 필요할 때만): `warp`(중심에서 뻗는 빛줄기 60개 + 장면이 1→1.15 로 커지며 화면을 덮음, 끝나도 덮개 유지) · `warpOff` · `found`(메달에 포드가 내려앉고 고리 충격파 + 불빛 고리) · `beam`(두 메달 사이로 빛 점이 달려가 선이 굵어짐) · `burst`(작은 입자 터짐) · `sector`(그 섹터 띠 전체가 밝아지고 구슬 사슬이 끝에서 끝까지 켜짐). 전부 탭하면 0.2초 안에 끝나고 Promise 를 푼다. `ui.calm` 이면 0.3초 페이드로 대체.

### 4.3 거점·기지 (43-meta)

**떠 있는 버튼**(`ui.hosts.float`, 지도 탭에서만 보인다): `수확`(쌓인 양 칩, 가득 차면 금색 맥박) · `지구 보급 ×n`(포드가 있을 때). 누르면 자원이 날아가고(`ui.fly`) 보라의 말 한 줄 토스트, `SZF.ads.slot('supply_collect')`.

**식민지 탭** — 맨 위 요약 카드: 시간당 생산 칩 3개 + 저장 게이지(찬 정도와 "가득까지 3h 20m") + `수확` 버튼. 아래:
- `내 거점`: 카드(둥근 축소판 · 이름 · 건물 아이콘 + 레벨 점 5개 · `+24/h` 칩 · 오른쪽에 `올리기` 버튼 = 아이콘 + 비용 숫자 하나). 카드를 누르면 거점 시트: 그 장면 그림 + 건물이 일하는 작은 움직임(연기·접시 회전 등 CSS) + 테오(거점 기술장)의 한마디 + 올리기.
- `세울 수 있는 곳`: 깼지만 아직 거점이 없는 목적지 카드 → `foundSheet(id)`.
- `foundSheet`: 그 장면 그림, 건물 선택 버튼(가능한 종류만: 얼음·제련·관측 / 경유지는 중계 기지 하나). 성향이 맞는 건물은 `100%` 금색 칩, 아니면 `60%`. 비용(첫 거점 `무료`). 확정 → `SZF.econ.found` → 시트 닫고 지도에서 `stage.fx('found')` → 다른 거점이 있으면 `stage.fx('beam')`.
- 거점이 하나도 없으면 빈 상태: 테오(거점 기술장) + `미션을 깨면 거점을 세울 수 있어요` 한 줄.

**기지 탭** — 2×2 큰 타일: `기술` `기록 보관소` `클래식 비행` `설정`. 그 아래 작은 통계 줄(비행 수 · 별 합계).
- 기술: 카드 6개(아이콘 · 이름 · 효과 한 줄 · 비용 dat · 상태: 보유/구매 가능/섹터 잠김). 구매는 확인 없이 즉시(되돌릴 수 없음은 카드에 작은 표시).
- 기록 보관소: 목록(등급 배지 A~D · 제목), 안 열린 항목은 `???`. 누르면 본문 시트(여기만 긴 글 허용). `save.codex` 에 읽음 표시.
- 클래식 비행: 스페이스-Z 그림 + 한 줄 + `건너가기`(→ `SZF.flight.classic()`), 오늘 받은 데이터 `n/40`.
- 설정: 소리 · 언어(6개) · 연출 줄이기 · 저장 코드 내보내기(복사)/가져오기(붙여넣기 → 확인) · 처음부터(두 번 확인).

### 4.4 연합전 (50-war)

규칙은 `SZFR`(30-rules.js)이 전부 한다. 화면은 상태를 그리고 명령을 모을 뿐 — **규칙 계산을 화면에 다시 쓰지 말 것**.
- 구조를 둘로 나눈다(3차에서 온라인 방이 같은 화면을 쓴다):
  `WarView(host, {seat, onSubmit(orders), onLeave})` = 지도·명령 입력·해결 연출 · `view.setState(state, {animate})` / `view.lock(bool)` / `view.destroy()` 와,
  `SoloDriver` = `SZFR.newGame` → 사람 명령 + `SZFR.bot` 명령 → `SZFR.resolve` → `view.setState`. `SZF.war.View = WarView` 로 내보낸다.
- **연합전 탭**: 맨 위 한 장 소개(문양 4개가 도는 작은 장식 + `링크 워` + 한 줄). `전선` 카드 4장(F1~F4: 지도 대표 그림 · 이름 · 별 · 잠금) · `자유 대전` 카드(지도 m1/m2 · 상대 수 · 봇 수준 고르고 시작) · `친구와 대전` 카드(자리만, `곧`).
- **전쟁 방** `ui.screen({cls:'szf-wr-room', dismiss:false, onBack})` + `ui.chrome(false)` + `ui.immersive(true)`:
  - 머리줄: 라운드 `3/8` · 좌석별 `문양 + 연결된 허브 수`(이게 점수 — 1초에 읽혀야 한다) · 내 추진제.
  - 지도: 노드 = 둥근 메달(축소판 `node.vista`) + 주인 색 테·문양 + 함대 세기 숫자 배지 + 구조물 아이콘(중계기/조선소). 허브는 별 표시. 항로 = SVG 선(내 중계망으로 이어진 선은 내 색으로 빛남, 끊긴 쪽은 점선·회색). 교란·파편 아이콘.
  - 명령 입력: 내 노드 탭 → 갈 수 있는 곳이 켜지고 각 목적지에 **예상 고리**(초록/노랑/빨강 = `SZFR.preview`) → 목적지 탭 → 보낼 수(−/＋, 기본 = 수비를 뺀 전부) → 화살표와 숫자가 지도에 남는다. 내 노드에서 `중계기` `조선소` `증강` 은 아래 행동 줄의 아이콘 버튼(비용 표시, 안 되면 흐림). 명령 점 3개(쓴 만큼 채워짐), 화살표를 다시 누르면 취소.
  - `확정` → 해결 연출(상태의 라운드 기록 `state.L` 을 순서대로: 이동 → 충돌(양쪽 숫자, 진 쪽이 흩어지며 물러남/소실) → 주인 바뀜(색이 번짐) → 끊김(선이 꺼짐)), 3~4초, 탭하면 건너뜀 → 라운드 요약 아이콘 3개(얻음·끊김·잃음).
  - 끝: 순위·별·보상(dat) 패널, `다시` / `나가기`. 전선이면 `save.war.fr[F]` 갱신(`SZF.save.commit`), 자유 대전은 `sk.w/l`.
  - 전선마다 새 규칙 한 줄을 **토스트로 한 번**(`FRONTS[i]` 의 안내 줄, `save.war.seen` 비트). 규칙 카드를 만들지 말 것.
  - 말투: 함대는 `회수`·`소실`. `캡슐` 은 쓰지 않는다. 연합의 승패 선언은 `BLOCS[id]` 의 줄.

## 5. 검수 도구

- 문법: `node -e "new Function(require('fs').readFileSync('<파일>','utf8'))"`.
- 화면: `node scripts/frontier/shot.mjs <steps.mjs>`(헤드리스 Edge, 한 번에 한 대 — 잠금이 순서를 세운다. 머리말에 쓰는 법). 자기 화면을 **직접 찍어서 눈으로 보고** 고칠 것 — 360×640 과 430×932 두 크기.
  - 자기 모듈만 넣은 시험 페이지를 만들려면: `python scripts/frontier/build.py` 는 `public/games/frontier/index.html` 한 장을 다시 쓴다. 다른 담당과 겹쳐도 원천이 같으면 결과가 같으니 돌려도 된다(쓰는 중인 남의 파일에 문법 오류가 있으면 페이지 전체 스크립트가 죽는다 — 그럴 땐 잠시 뒤 다시).
  - 저장 상태를 미리 넣어 찍기: `p.open(url, {clear:true, storage:{szf_save:{…}}})`.
- 끝나면 남은 `msedge`·`edgeprof_szf_*` 가 없는지 확인.

## 증인 등록 (2026-12-10, `44-witness.js`)
- 첫 출격 전 한 번: **조종사 고르기**(카드마다 `SZF.cast.hero` 큰 그림 · 이름 · 한 줄) → **후원 연합 고르기**(한 번에 한 장, 옆으로 넘기기·화살표·점 4개). 탭 세 번(조종사 확인 → 넘기기(선택) → 시작).
- 연합 카드: 대표 큰 그림 · 직함+이름 · 연합 이름+문양 · 신조 · 환영 한 줄(`BLOCS[b].welcome`) · 한 단추. 연합 사이에 성능 차이는 없다.
- 첫 카드: `?bloc=<id>` → 없으면 저장 `created` 에서 뽑은 기기 고정 무작위. 저장 맨 위 칸 `bloc`, 규칙은 `SZF.econ.setBloc`(첫 변경 무료·주말은 다음 월요일·시즌에 한 번).
- 소속 없는 기존 저장: 연합전 탭을 처음 열 때 연합 고르기만 한 번(`war.seen` 비트 1024). 기지 > 설정에서 언제든.
- 누가 어디서 말하나: 제목·결과 = 증인(고른 조종사, 테두리 = 후원 연합 색) · 브리핑·구역 닫기·기지 = 보라 · 식민지 = 테오 · 연합전 머리 = 내 연합 대표 · 링크 워 끝 = 이긴 쪽(졌을 때)/2등 쪽(이겼을 때) 대표(사람 상대는 `a-<연합>` 아바타).

## 성채전 서버 연결 (2026-12-11, `73-siegenet.js` → `SZF.siegeNet`, DOM 없음)
- 화면은 `SZF.siege.viewModel()` 만 읽는다. 서버가 켜지면 `vm.world === 'shared'`, `vm.mode === 'sv'`, `vm.net = {shared, state, why, stale, ageMs, outbox, opened, loggedIn, guest:{active, full, line}}`, 성채 칸에 `keeper('me'|닉네임|'')·keeperName·keeperMe·pending·fresh·hidden·atkBloc·canPreset`, `vm.keeperOf`, `vm.fort.canFort`.
- **서버를 거치는 함수는 `await` 로 받는다**: `vote·fort·setPreset·claimMuster·claimShare` 는 기기 주에는 일반 객체, 서버 주에는 Promise 를 돌려준다.
- 화면이 보이는 동안 `SZF.siegeNet.watch(true, opt)`, 닫히면 `watch(false)`(20초 한 번). `opt = {after, busy}` 는 **처음 시작할 때만**: `busy()` 가 거짓인 상태가 연속 `after` ms 이어진 뒤에 첫 전황. 52-siege 는 연합전 탭 = 바로, 지도 = `{after:3000, busy:mapBusy}`, 연합전 탭이 잠긴 저장(`SZF.econ.stars('m03')` 이 0)·소속 없는 저장은 켜지 않는다(SIEGE §7.1). 성채전 행동 뒤 전황을 다시 부르지 않는다. 막대는 `siegeNet.bar(주, 섹터, 편, 서버값)` 한 곳이 정한다(SIEGE §7.1 '내 점수와 막대'). `siege:net` 이벤트(`kind: view|off|out|ack|err|vote|fort|opened`)로 다시 그린다.
- 새 글자는 `SZF.siegeNet.text(키, 언어)` · `err.text(코드, 언어)`. 글자 수 규칙: 손님 몫 한 줄 외에는 연합전 탭에 줄을 늘리지 않는다 — 기존 줄의 글자를 바꾼다(`이 기기의 세계예요` → 공유 세계 표시).
- 한 번 서버 주가 된 기기는 기기 안 성채를 더 보이지 않는다(`모두의 전황이 열렸어요` 한 번). 새 주 전황이 아직 없으면 `vm.world === 'stale'` — 지난 주 주인만 `fresh:false` 로(§7.2).
- 2차 검토 뒤: 머리 칩은 그림뿐 · 눌리는 면 44px · 손님 몫 줄은 칩 줄 자리 · 상자는 탭 간 자리(lease)·`who` 태그(§7.2). 새 API: `siegeNet.settled()`, `myVote(주)`, `finalPts(주)`, `siege._onSettle`.


## 성채전 공유 세계 화면 (2026-12-11, `52-siege.js|css`)
- 머리 줄 칩 `.sg-sv`(서버 방식 표시 · 연결 대기 · 올리는 중 n), 본문 `.sg-body` 는 `build()` 로 제자리에서 다시 그린다(`repaintCards()` — 탭 전체를 다시 그리지 않는다). 카드 목록은 문서 밖에 있는 카드를 버리지 않고 4장까지 기억한다.
- 성채 줄 글 맞추기 `fitRow`(그린 뒤 `requestAnimationFrame`, 창 크기·글꼴 로드 때 다시): 이름 자르지 않음 · 표지는 통째로 또는 그림만(`.sg-tag.ic`) · 소식 두 줄(`.wrap`) · 화살표 빼기(`.nogo`) · 이름 글자 줄이기(`.sm`). 시트가 열려 있으면 토스트 자리는 위(`body:has(.szf-layer.sg-sheet) .szf-h-toast`).
- 캡처 도구: `scripts/frontier/siege-fake.mjs`(`installFake`, `openOffline`) — 페이지 안 통신 주입. 시나리오 필드는 파일 머리 주석. 흉내 서버는 받아 준 점수를 막대에 더하고(`lag` 기본 15초 어깨너머 표), `err`·`slow` 로 거절·느린 답을 낸다. `install(scn, deps)` 의 deps 로 시험(`siegenet.test.mjs` P4)이 timer·store 를 바꿔 끼운다.

## 흔적·오는 빛·세계 전선 띠·도전장 (2026-12-11, `72-traces.js|css`)
- 연결부: 41 `openDest`(`SZF.traces.destLine/destBeacons`)·`attempt`(`lightPick/applyLight`)·`playMission`(`afterFlight`) · 결과 화면 `rxEl`(`ctl.addRx(node)` — 칩·도전장 줄이 들어가는 flex 줄, 버튼은 안 밀림) · 42 `stage.lightLayer/markerId/route/pulse` · 71 `station.slots.world`·`extras`·`onCh`·방송 `ch` · 44 소속 바꾸기 `traces.blocHook` · 90 `traces.boot()`(`?ch=`).
- 서버가 없거나 로그인 전이면 서버 줄은 그리지 않는다. 사용자 속성 색(`--bc`)은 `ui.h` 의 style 객체로 못 넣는다 → 72 안의 `h()` 가 `bc` 키로 받는다.
- 검수: `scratchpad/spz/social/t1~t5.mjs`(`social-fake.mjs` 의 흔적·세계·감사·시즌 보상·소속 잠금 RPC 사용), 360×640·390×844, 탭 5개 폭 69px(ko·en·es).
- 2026-12-11 빛길: 정거장 머리줄에 `감사 n` 칩(받을 게 있을 때만, 오늘 몫 0 이면 흐림·누르면 안내 한 줄) · `?hs=` 는 건넨 사람 얼굴+휘장 카드로 미리 보기(내 초대·이미 이어짐·끝난 초대는 각각 카드/한 줄) · 사람 카드에 `신고` · 도전장 결과는 내 카드 왼쪽 고정 · 스페인어·포르투갈어 `오늘의 우세` 머리는 `Ventaja hoy`·`Vantagem hoje`, 시즌 칩은 `Quedan n días`·`Faltam n dias`(360px 한 줄). 규칙은 SOCIAL.md 끝 절.
